"""Comprehensive backend tests for the Groq + Edge TTS Voice Companion USP."""

from __future__ import annotations

import io
import math
import struct
import sys
import wave
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.api.voice_companion import get_groq_client, get_tts_provider, voice_rate_limiter  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.database.auth_repository import AuthRepository  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402
from app.voice.groq_client import (  # noqa: E402
    GroqClient,
    GroqNotConfiguredError,
    GroqRateLimitError,
    GroqTimeoutError,
)
from app.voice.tts_service import EdgeTtsProvider, TtsUnavailableError  # noqa: E402
from tests.test_grievances import InMemoryCollection, InMemoryDatabase  # noqa: E402


def _make_wav_bytes(duration_s: float = 1.0, amplitude: int = 8000, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    n_frames = int(duration_s * rate)
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        samples = [
            int(amplitude * math.sin(2 * math.pi * 440.0 * i / rate))
            for i in range(n_frames)
        ]
        wf.writeframes(struct.pack(f"<{n_frames}h", *samples))
    return buf.getvalue()


def _build_voice_db() -> InMemoryDatabase:
    db = InMemoryDatabase()
    db._collections["users"] = InMemoryCollection()
    db._collections["auth_sessions"] = InMemoryCollection()
    db._collections["audit_logs"] = InMemoryCollection()
    db._collections["voice_companion_sessions"] = InMemoryCollection()
    return db


def _csrf_headers(client: AsyncClient) -> dict[str, str]:
    token = client.cookies.get("gg_csrf_token") or ""
    return {"X-CSRF-Token": token}


class _FakeGroqClient(GroqClient):
    def __init__(self, *, mode: str = "ok") -> None:
        super().__init__(api_key="gsk_test_mock_key")
        self._mode = mode
        self.turn = 0

    async def transcribe_audio(self, *, audio_bytes, filename="recording.wav", content_type="audio/wav", language_hint=None):
        if self._mode == "missing":
            raise GroqNotConfiguredError("GROQ_API_KEY missing.")
        if self._mode == "rate_limit":
            raise GroqRateLimitError("Rate limit reached.")
        if self._mode == "timeout":
            raise GroqTimeoutError("Timed out.")
        lang = language_hint or "English"
        samples = {
            "Marathi": "आमच्या भागात चार दिवसांपासून पाणी नाही.",
            "Hindi": "हमारे इलाके में चार दिनों से पानी नहीं आ रहा है।",
            "English": "No water supply in our ward for four days.",
        }
        return samples[lang], lang

    async def chat_json(self, *, messages, temperature=0.2, max_tokens=900):
        self.turn += 1
        user_msg = messages[-1]["content"]
        if "GG-2026-" in user_msg:
            return {
                "intent": "track_grievance",
                "assistant_reply": "Checking your grievance status now.",
                "grievance_id": None,
                "extracted_fields": {},
            }
        if self.turn == 1:
            return {
                "intent": "submit_grievance",
                "assistant_reply": "Please tell me your district, taluka, and locality.",
                "grievance_id": None,
                "extracted_fields": {
                    "title": "Water supply outage",
                    "description": "No water supply in our ward for four days.",
                    "category_id": "C001",
                },
            }
        return {
            "intent": "provide_missing_information",
            "assistant_reply": "All details collected. Please review and confirm submission.",
            "grievance_id": None,
            "extracted_fields": {
                "district": "Pune",
                "taluka": "Haveli",
                "village_or_city": "Kothrud",
            },
        }


class _FakeTtsProvider(EdgeTtsProvider):
    def __init__(self, *, fail: bool = False) -> None:
        self._fail = fail

    async def synthesize_mp3(self, *, text: str, language: str = "English") -> bytes:
        if self._fail:
            raise TtsUnavailableError("Edge TTS unavailable.")
        return b"ID3FAKE_MP3_BYTES"


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_voice_companion_stt_chat_ownership_confirm_and_tts() -> None:
    voice_rate_limiter._attempts.clear()
    db = _build_voice_db()
    fake_groq = _FakeGroqClient(mode="ok")
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_groq_client] = lambda: fake_groq
    app.dependency_overrides[get_tts_provider] = lambda: _FakeTtsProvider(fail=False)

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as anon:
            # Unauthenticated blocked
            unauth = await anon.post(
                "/api/v1/voice-companion/chat",
                json={"message": "hello", "language": "English"},
            )
            assert unauth.status_code == 401

        # Register Citizen A and Citizen B
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a:
            r_a = await cit_a.post(
                "/api/v1/auth/register",
                json={"full_name": "Citizen A", "email": "cita@example.com", "password": "Password123!"},
            )
            assert r_a.status_code == 201
            headers_a = _csrf_headers(cit_a)

            # 1. STT across Marathi, Hindi, English
            wav = _make_wav_bytes(duration_s=1.0, amplitude=8000)
            for lang in ("Marathi", "Hindi", "English"):
                stt_res = await cit_a.post(
                    f"/api/v1/voice-companion/transcribe?language={lang}",
                    content=wav,
                    headers={**headers_a, "Content-Type": "audio/wav"},
                )
                assert stt_res.status_code == 200
                assert stt_res.json()["detected_language"] == lang
                assert stt_res.json()["provider"] == "groq"

            # Invalid audio rejected
            bad_mime = await cit_a.post(
                "/api/v1/voice-companion/transcribe",
                content=wav,
                headers={**headers_a, "Content-Type": "audio/ogg"},
            )
            assert bad_mime.status_code == 415

            silent_wav = _make_wav_bytes(duration_s=1.0, amplitude=0)
            silent_res = await cit_a.post(
                "/api/v1/voice-companion/transcribe",
                content=silent_wav,
                headers={**headers_a, "Content-Type": "audio/wav"},
            )
            assert silent_res.status_code == 422

            # 2. Multi-turn chat + clarification + confirmation
            t1 = await cit_a.post(
                "/api/v1/voice-companion/chat",
                json={"message": "No water supply for four days.", "language": "English"},
                headers=headers_a,
            )
            assert t1.status_code == 200
            d1 = t1.json()
            assert d1["intent"] == "submit_grievance"
            assert d1["requires_confirmation"] is False
            assert "district" in d1["draft"]["missing_fields"]
            sid = d1["session_id"]

            t2 = await cit_a.post(
                "/api/v1/voice-companion/chat",
                json={"session_id": sid, "message": "Pune, Haveli, Kothrud", "language": "English"},
                headers=headers_a,
            )
            assert t2.status_code == 200
            d2 = t2.json()
            assert d2["requires_confirmation"] is True
            assert d2["draft"]["ready_for_confirmation"] is True

            # Confirm=False is rejected
            no_confirm = await cit_a.post(
                "/api/v1/voice-companion/confirm-submit",
                json={
                    "session_id": sid,
                    "title": "Water supply outage",
                    "description": "No water supply in our ward for four days.",
                    "language": "English",
                    "category_id": "C001",
                    "district": "Pune",
                    "taluka": "Haveli",
                    "village_or_city": "Kothrud",
                    "confirm_submission": False,
                },
                headers=headers_a,
            )
            assert no_confirm.status_code == 400

            # Explicit Confirm=True creates grievance
            sub = await cit_a.post(
                "/api/v1/voice-companion/confirm-submit",
                json={
                    "session_id": sid,
                    "title": "Water supply outage",
                    "description": "No water supply in our ward for four days.",
                    "language": "English",
                    "category_id": "C001",
                    "district": "Pune",
                    "taluka": "Haveli",
                    "village_or_city": "Kothrud",
                    "confirm_submission": True,
                },
                headers=headers_a,
            )
            assert sub.status_code == 201
            gid_a = sub.json()["grievance_id"]

            # Duplicate confirmation on same session blocked with 409
            dup = await cit_a.post(
                "/api/v1/voice-companion/confirm-submit",
                json={
                    "session_id": sid,
                    "title": "Water supply outage",
                    "description": "No water supply in our ward for four days.",
                    "language": "English",
                    "category_id": "C001",
                    "district": "Pune",
                    "taluka": "Haveli",
                    "village_or_city": "Kothrud",
                    "confirm_submission": True,
                },
                headers=headers_a,
            )
            assert dup.status_code == 409

            # Own status lookup succeeds
            own_track = await cit_a.post(
                "/api/v1/voice-companion/chat",
                json={"message": f"Track {gid_a}", "language": "English"},
                headers=headers_a,
            )
            assert own_track.status_code == 200
            assert own_track.json()["grievance_status"]["found"] is True
            assert own_track.json()["grievance_status"]["grievance_id"] == gid_a

            # TTS returns MP3
            tts_ok = await cit_a.post(
                "/api/v1/voice-companion/tts",
                json={"text": "आपली तक्रार नोंदवली गेली आहे.", "language": "Marathi"},
                headers=headers_a,
            )
            assert tts_ok.status_code == 200
            assert tts_ok.headers["content-type"].startswith("audio/mpeg")

        # Citizen B cannot view Citizen A's grievance via Voice Companion
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_b:
            await cit_b.post(
                "/api/v1/auth/register",
                json={"full_name": "Citizen B", "email": "citb@example.com", "password": "Password123!"},
            )
            cross = await cit_b.post(
                "/api/v1/voice-companion/chat",
                json={"message": f"Track {gid_a}", "language": "English"},
                headers=_csrf_headers(cit_b),
            )
            assert cross.status_code == 200
            assert cross.json()["grievance_status"]["found"] is False
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_voice_companion_error_mappings_and_tts_fallback_status() -> None:
    voice_rate_limiter._attempts.clear()
    db = _build_voice_db()
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_tts_provider] = lambda: _FakeTtsProvider(fail=True)

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            await client.post(
                "/api/v1/auth/register",
                json={"full_name": "Error Test Citizen", "email": "errcit@example.com", "password": "Password123!"},
            )
            headers = _csrf_headers(client)
            wav = _make_wav_bytes(duration_s=1.0, amplitude=8000)

            for mode, expected_code in [("missing", 503), ("rate_limit", 429), ("timeout", 504)]:
                app.dependency_overrides[get_groq_client] = lambda m=mode: _FakeGroqClient(mode=m)
                res = await client.post(
                    "/api/v1/voice-companion/transcribe",
                    content=wav,
                    headers={**headers, "Content-Type": "audio/wav"},
                )
                assert res.status_code == expected_code

            unrelated = await client.post(
                "/api/v1/voice-companion/tts",
                json={"text": "in java give mi hello word", "language": "English"},
                headers=headers,
            )
            assert unrelated.status_code == 422

            # Edge TTS failure returns 503 so frontend triggers SpeechSynthesis fallback
            tts_fail = await client.post(
                "/api/v1/voice-companion/tts",
                json={"text": "Your grievance is under review.", "language": "English"},
                headers=headers,
            )
            assert tts_fail.status_code == 503
    finally:
        app.dependency_overrides.clear()
