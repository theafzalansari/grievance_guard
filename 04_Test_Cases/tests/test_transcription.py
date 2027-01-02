"""Tests for multilingual speech-to-text (mocked Gemini; no live quota, no real audio stored)."""

import asyncio
import io
import json
import logging
import math
import struct
import wave
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from google.genai import errors as genai_errors
from fastapi.testclient import TestClient

from app.ai.gemini_client import (  # noqa: E402
    GeminiAuthError,
    GeminiClient,
    GeminiMalformedResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.ai.transcription_service import (  # noqa: E402
    TranscriptionInputError,
    TranscriptionService,
    devanagari_letter_ratio,
    inspect_wav,
    normalize_content_type,
)
from app.ai.transcription_schemas import GeminiTranscriptionPayload  # noqa: E402
from app.api.ai_intake import get_transcription_service  # noqa: E402
from app.main import app  # noqa: E402
from app.voice.groq_client import GroqClient, GroqRateLimitError, GroqUnavailableError  # noqa: E402

URL = "/api/v1/ai/intake/transcribe"
WAV_HEADERS = {"Content-Type": "audio/wav"}


def make_wav(
    seconds: float = 2.0,
    amplitude: int = 8000,
    rate: int = 16000,
    channels: int = 1,
    sample_width: int = 2,
) -> bytes:
    """Build an in-memory PCM WAV containing a 440 Hz tone (or silence when amplitude=0)."""
    buffer = io.BytesIO()
    frames = int(seconds * rate)
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(sample_width)
        wav.setframerate(rate)
        if sample_width == 2:
            data = b"".join(
                struct.pack("<h", int(amplitude * math.sin(2 * math.pi * 440 * i / rate)))
                * channels
                for i in range(frames)
            )
        else:
            data = b"\x80" * frames * channels
        wav.writeframes(data)
    return buffer.getvalue()


def gemini_reply(**overrides: object) -> MagicMock:
    payload = {
        "speech_detected": True,
        "transcript": "आमच्या भागात पाणी येत नाही.",
        "detected_language": "Marathi",
    }
    payload.update(overrides)
    response = MagicMock()
    response.text = json.dumps(payload, ensure_ascii=False)
    return response


def build_client(
    reply: MagicMock | None = None,
    side_effect: Exception | None = None,
    groq_client: GroqClient | None = None,
    **service_overrides: object,
) -> tuple[TestClient, AsyncMock]:
    """Wire the endpoint to a GeminiClient whose SDK call is mocked."""
    gemini = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-2.5-flash")
    generate = AsyncMock(return_value=reply or gemini_reply(), side_effect=side_effect)
    fake_sdk = MagicMock()
    fake_sdk.aio.models.generate_content = generate
    gemini._client = fake_sdk  # noqa: SLF001 - inject mocked SDK client
    kwargs: dict[str, object] = {
        "max_audio_bytes": 5_000_000,
        "max_duration_seconds": 90.0,
        "min_duration_seconds": 0.5,
        "timeout_seconds": 45.0,
    }
    kwargs.update(service_overrides)
    app.dependency_overrides[get_transcription_service] = lambda: TranscriptionService(
        gemini_client=gemini, groq_client=groq_client, **kwargs  # type: ignore[arg-type]
    )
    return TestClient(app), generate


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


@pytest.mark.parametrize(
    ("language", "text"),
    [
        ("Marathi", "आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही."),
        ("Hindi", "हमारे इलाके में पिछले चार दिनों से पानी नहीं आ रहा है।"),
        ("English", "There has been no water supply in our area for four days."),
    ],
)
def test_transcribe_marathi_hindi_english_preserves_unicode(language: str, text: str) -> None:
    client, generate = build_client(
        gemini_reply(transcript=f"  {text}  ", detected_language=language)
    )
    resp = client.post(f"{URL}?language={language}", content=make_wav(), headers=WAV_HEADERS)

    assert resp.status_code == 200
    body = resp.json()
    assert body["transcript"] == text
    assert body["detected_language"] == language
    assert body["requires_user_review"] is True
    assert body["duration_seconds"] == pytest.approx(2.0, abs=0.05)

    generate.assert_awaited_once()
    contents = generate.await_args.kwargs["contents"]
    assert contents[0].inline_data.mime_type == "audio/wav"
    assert language in contents[1]


def test_transcribe_without_language_hint_and_content_type_parameters() -> None:
    client, _ = build_client()
    resp = client.post(
        URL, content=make_wav(), headers={"Content-Type": "Audio/WAV; charset=binary"}
    )
    assert resp.status_code == 200


def test_stereo_wav_is_accepted() -> None:
    client, _ = build_client()
    assert client.post(URL, content=make_wav(channels=2), headers=WAV_HEADERS).status_code == 200


def test_empty_body_returns_400_without_calling_gemini() -> None:
    client, generate = build_client()
    resp = client.post(URL, content=b"", headers=WAV_HEADERS)
    assert resp.status_code == 400
    generate.assert_not_awaited()


def test_corrupt_audio_returns_400() -> None:
    client, generate = build_client()
    resp = client.post(URL, content=b"not a wav file at all" * 50, headers=WAV_HEADERS)
    assert resp.status_code == 400
    generate.assert_not_awaited()


def test_unsupported_sample_width_returns_400() -> None:
    client, _ = build_client()
    resp = client.post(URL, content=make_wav(sample_width=1), headers=WAV_HEADERS)
    assert resp.status_code == 400


@pytest.mark.parametrize("content_type", ["audio/webm", "application/json", ""])
def test_unsupported_content_type_returns_415(content_type: str) -> None:
    client, generate = build_client()
    resp = client.post(URL, content=make_wav(), headers={"Content-Type": content_type})
    assert resp.status_code == 415
    generate.assert_not_awaited()


def test_oversized_audio_returns_413() -> None:
    client, generate = build_client(max_audio_bytes=20_000)
    resp = client.post(URL, content=make_wav(seconds=2.0), headers=WAV_HEADERS)
    assert resp.status_code == 413
    generate.assert_not_awaited()


def test_over_duration_audio_returns_413() -> None:
    client, generate = build_client(max_duration_seconds=5.0)
    resp = client.post(URL, content=make_wav(seconds=7.0), headers=WAV_HEADERS)
    assert resp.status_code == 413
    assert "too long" in resp.json()["detail"]
    generate.assert_not_awaited()


def test_silent_audio_returns_422_without_calling_gemini() -> None:
    client, generate = build_client()
    resp = client.post(URL, content=make_wav(amplitude=0), headers=WAV_HEADERS)
    assert resp.status_code == 422
    assert "too quiet" in resp.json()["detail"]
    generate.assert_not_awaited()


def test_too_short_audio_returns_422() -> None:
    client, generate = build_client()
    resp = client.post(URL, content=make_wav(seconds=0.1), headers=WAV_HEADERS)
    assert resp.status_code == 422
    assert "too short" in resp.json()["detail"]
    generate.assert_not_awaited()


@pytest.mark.parametrize(
    "reply",
    [
        gemini_reply(speech_detected=False, transcript=""),
        gemini_reply(speech_detected=True, transcript="   "),
    ],
)
def test_gemini_reports_no_speech_returns_422(reply: MagicMock) -> None:
    client, _ = build_client(reply)
    response = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert response.status_code == 422
    assert "No clear speech was recognized" in response.json()["detail"]


def test_gemini_no_speech_log_contains_metadata_not_transcript(caplog) -> None:
    private_transcript = "transcript text must not be logged"
    client, _ = build_client(
        gemini_reply(speech_detected=False, transcript=private_transcript)
    )

    with caplog.at_level(logging.WARNING, logger="app.ai.transcription_service"):
        response = client.post(URL, content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 422
    assert "Gemini did not detect speech in recording" in caplog.text
    assert "2.00s" in caplog.text
    assert "peak=" in caplog.text
    assert private_transcript not in caplog.text


def test_invalid_language_query_returns_422() -> None:
    client, _ = build_client()
    resp = client.post(f"{URL}?language=French", content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == 422


def test_overlong_transcript_is_truncated_to_schema_limit() -> None:
    client, _ = build_client(gemini_reply(transcript="क" * 6000, detected_language="Hindi"))
    resp = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == 200
    assert len(resp.json()["transcript"]) == 5000


def test_roman_first_reply_retries_and_uses_devanagari_reply() -> None:
    client, generate = build_client()
    generate.side_effect = [
        gemini_reply(transcript="mein kho pao to aapke liye game hai", detected_language="Hindi"),
        gemini_reply(transcript="मैं खो पाऊँ तो आपके लिए गेम है", detected_language="Hindi"),
    ]

    response = client.post(f"{URL}?language=Hindi", content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 200
    assert response.json()["transcript"] == "मैं खो पाऊँ तो आपके लिए गेम है"
    assert generate.await_count == 2
    assert (
        generate.await_args_list[0].kwargs["contents"][0].inline_data.data
        == generate.await_args_list[1].kwargs["contents"][0].inline_data.data
    )
    assert "Your previous answer used Roman script" in generate.await_args_list[1].kwargs[
        "contents"
    ][1]


def test_roman_retry_reply_returns_first_without_third_call() -> None:
    first = "mein kho pao to aapke liye game hai"
    client, generate = build_client()
    generate.side_effect = [
        gemini_reply(transcript=first, detected_language="Hindi"),
        gemini_reply(transcript="main kho paun to tumhare liye game hai", detected_language="Hindi"),
    ]

    response = client.post(f"{URL}?language=Hindi", content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 200
    assert response.json()["transcript"] == first
    assert generate.await_count == 2


def test_english_hint_with_latin_transcript_does_not_retry() -> None:
    transcript = "There is no water in our area."
    client, generate = build_client(
        gemini_reply(transcript=transcript, detected_language="English")
    )

    response = client.post(f"{URL}?language=English", content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 200
    assert response.json()["transcript"] == transcript
    assert generate.await_count == 1


def test_devanagari_transcript_does_not_retry_and_preserves_unicode() -> None:
    cases = [
        ("Hindi", "हमारे इलाके में पिछले चार दिनों से पानी नहीं आ रहा है।"),
        ("Marathi", "आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही."),
    ]
    for language, transcript in cases:
        client, generate = build_client(
            gemini_reply(transcript=transcript, detected_language=language)
        )

        response = client.post(
            f"{URL}?language={language}", content=make_wav(), headers=WAV_HEADERS
        )

        assert response.status_code == 200
        assert response.json()["transcript"] == transcript
        assert transcript.encode("utf-8") in response.content
        assert generate.await_count == 1


def test_detected_indic_language_without_hint_retries_roman_script() -> None:
    client, generate = build_client()
    generate.side_effect = [
        gemini_reply(transcript="hamare ilake mein paani nahi aa raha", detected_language="Hindi"),
        gemini_reply(transcript="हमारे इलाके में पानी नहीं आ रहा", detected_language="Hindi"),
    ]

    response = client.post(URL, content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 200
    assert response.json()["transcript"] == "हमारे इलाके में पानी नहीं आ रहा"
    assert generate.await_count == 2
    retry_prompt = generate.await_args_list[1].kwargs["contents"][1]
    assert "language is unknown" in retry_prompt
    assert "Your previous answer used Roman script" in retry_prompt


def test_devanagari_letter_ratio_counts_only_unicode_letters() -> None:
    assert devanagari_letter_ratio("नमस्ते 123!") == 1.0
    assert devanagari_letter_ratio("नमस्ते hello") == pytest.approx(4 / 9)
    assert devanagari_letter_ratio("123!?") == 0.0


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (GeminiNotConfiguredError("Gemini API key is not configured."), 503),
        (GeminiAuthError("auth"), 503),
        (GeminiUnavailableError("down"), 503),
        (GeminiQuotaError("quota"), 429),
        (GeminiTimeoutError("slow"), 504),
        (GeminiMalformedResponseError("bad"), 502),
    ],
)
def test_gemini_failures_map_to_http_statuses(error: Exception, expected_status: int) -> None:
    client, _ = build_client()
    service = app.dependency_overrides[get_transcription_service]()
    with patch.object(service._gemini, "transcribe_audio", AsyncMock(side_effect=error)):  # noqa: SLF001
        resp = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == expected_status
    assert isinstance(resp.json()["detail"], str)


@pytest.mark.parametrize(
    "error",
    [
        GeminiQuotaError("quota"),
        GeminiTimeoutError("slow"),
        GeminiAuthError("AI service authentication failed."),
        GeminiUnavailableError("AI service is temporarily unavailable."),
    ],
)
def test_gemini_auth_or_unavailable_falls_back_to_groq(error: Exception) -> None:
    audio_bytes = make_wav()
    groq = MagicMock(spec=GroqClient)
    groq.is_configured = True
    groq.transcribe_audio = AsyncMock(
        return_value=("आमच्या भागात पाणी येत नाही.", "Marathi")
    )
    client, generate = build_client(side_effect=error, groq_client=groq)

    response = client.post(
        f"{URL}?language=Marathi", content=audio_bytes, headers=WAV_HEADERS
    )

    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "transcript": "आमच्या भागात पाणी येत नाही.",
        "detected_language": "Marathi",
        "duration_seconds": pytest.approx(2.0, abs=0.05),
        "requires_user_review": True,
    }
    generate.assert_awaited_once()
    groq.transcribe_audio.assert_awaited_once_with(
        audio_bytes=audio_bytes,
        content_type="audio/wav",
        language_hint="Marathi",
    )


def test_failed_gemini_and_groq_fallback_returns_clean_503() -> None:
    groq = MagicMock(spec=GroqClient)
    groq.is_configured = True
    groq.transcribe_audio = AsyncMock(
        side_effect=GroqUnavailableError("Voice service is temporarily unavailable.")
    )
    client, _ = build_client(
        side_effect=GeminiUnavailableError("AI service is temporarily unavailable."),
        groq_client=groq,
    )

    response = client.post(URL, content=make_wav(), headers=WAV_HEADERS)

    assert response.status_code == 503
    assert response.json() == {
        "detail": "Unable to reach the voice service. Please type your complaint."
    }


def test_missing_api_key_end_to_end_returns_503() -> None:
    gemini = GeminiClient(api_key=None, model="gemini-2.5-flash")
    app.dependency_overrides[get_transcription_service] = lambda: TranscriptionService(
        gemini_client=gemini,
        max_audio_bytes=5_000_000,
        max_duration_seconds=90.0,
        min_duration_seconds=0.5,
        timeout_seconds=45.0,
    )
    resp = TestClient(app).post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == 503


def test_gemini_sdk_exception_maps_to_unavailable() -> None:
    client, _ = build_client(side_effect=RuntimeError("network down"))
    resp = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == 503


def test_transcription_api_error_log_redacts_key_and_truncates(caplog) -> None:
    api_key = "AIzaFakeTestKey123"
    error = genai_errors.APIError(
        503,
        {
            "status": "UNAVAILABLE",
            "message": f"Service rejected api_key={api_key}. " + ("x" * 400),
        },
    )
    gemini = GeminiClient(api_key=api_key, model="gemini-2.5-flash")
    fake_sdk = MagicMock()
    fake_sdk.aio.models.generate_content = AsyncMock(side_effect=error)
    gemini._client = fake_sdk  # noqa: SLF001 - inject mocked SDK client

    with caplog.at_level(logging.WARNING, logger="app.ai.gemini_client"):
        with pytest.raises(GeminiUnavailableError):
            asyncio.run(
                gemini.transcribe_audio(
                    audio_bytes=make_wav(),
                    mime_type="audio/wav",
                    language_hint="English",
                    timeout_seconds=5,
                )
            )

    records = [
        record
        for record in caplog.records
        if record.name == "app.ai.gemini_client"
        and "Gemini transcription API error" in record.getMessage()
    ]
    assert len(records) == 1
    assert records[0].args[0] == 503
    assert "UNAVAILABLE" in records[0].args[1]
    assert len(records[0].args[1]) <= 300
    assert api_key not in caplog.text


def test_gemini_malformed_json_returns_502() -> None:
    bad = MagicMock()
    bad.text = "not json {"
    client, _ = build_client(bad)
    assert client.post(URL, content=make_wav(), headers=WAV_HEADERS).status_code == 502


def test_gemini_empty_response_returns_502() -> None:
    empty = MagicMock()
    empty.text = ""
    client, _ = build_client(empty)
    assert client.post(URL, content=make_wav(), headers=WAV_HEADERS).status_code == 502


def test_endpoint_never_touches_database_or_filesystem() -> None:
    """Transcription must not create grievances or persist audio."""
    client, _ = build_client()
    with patch("builtins.open", side_effect=AssertionError("audio must not be written")):
        resp = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert resp.status_code == 200
    assert "grievance_id" not in resp.json()


def test_inspect_wav_reports_duration_and_peak() -> None:
    duration, peak = inspect_wav(make_wav(seconds=1.5, amplitude=10000))
    assert duration == pytest.approx(1.5, abs=0.01)
    assert 9000 < peak <= 10000
    with pytest.raises(TranscriptionInputError):
        inspect_wav(b"")


def test_normalize_content_type() -> None:
    assert normalize_content_type("Audio/WAV; codecs=1") == "audio/wav"
    assert normalize_content_type(None) == ""


def test_gemini_client_transcribe_audio_success_and_not_configured() -> None:
    gemini = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-2.5-flash")
    fake_sdk = MagicMock()
    fake_sdk.aio.models.generate_content = AsyncMock(return_value=gemini_reply())
    gemini._client = fake_sdk  # noqa: SLF001
    audio_bytes = make_wav()
    payload = asyncio.run(
        gemini.transcribe_audio(
            audio_bytes=audio_bytes,
            mime_type="audio/wav",
            language_hint="Marathi",
            timeout_seconds=5,
        )
    )
    assert payload.speech_detected is True
    assert payload.transcript.startswith("आमच्या")
    call = fake_sdk.aio.models.generate_content.await_args
    assert call.kwargs["model"] == "gemini-2.5-flash"
    contents = call.kwargs["contents"]
    assert contents[0].inline_data.mime_type == "audio/wav"
    assert contents[0].inline_data.data == audio_bytes
    assert "selected Marathi" in contents[1]
    config = call.kwargs["config"]
    assert config.system_instruction
    assert config.temperature == 0.0
    assert config.response_mime_type == "application/json"
    assert config.response_schema is GeminiTranscriptionPayload
    assert config.http_options.timeout == 5000

    with pytest.raises(GeminiNotConfiguredError):
        asyncio.run(
            GeminiClient(api_key=None, model="m").transcribe_audio(
                audio_bytes=b"x", mime_type="audio/wav", language_hint=None, timeout_seconds=5
            )
        )


def test_groq_quota_during_fallback_preserves_manual_option():
    groq = MagicMock(spec=GroqClient)
    groq.is_configured = True
    groq.transcribe_audio = AsyncMock(side_effect=GroqRateLimitError("private provider text"))
    client, _ = build_client(side_effect=GeminiNotConfiguredError("missing"), groq_client=groq)
    response = client.post(URL, content=make_wav(), headers=WAV_HEADERS)
    assert response.status_code == 429
    assert "Type your complaint" in response.json()["detail"]
    assert "private provider text" not in response.text
