"""Edge TTS provider abstraction for Marathi, Hindi, and Indian English speech output.

Note: `edge-tts` uses Microsoft Edge's online neural TTS endpoint and is not an
officially supported enterprise Microsoft Azure API. Audio is synthesized in memory
and returned directly to the client; nothing is persisted on disk.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod

import edge_tts

from app.models.grievance import GrievanceLanguage

logger = logging.getLogger(__name__)

# Verified against edge_tts.list_voices() for mr-IN, hi-IN, en-IN
EDGE_VOICE_MAP: dict[GrievanceLanguage, str] = {
    "Marathi": "mr-IN-AarohiNeural",
    "Hindi": "hi-IN-SwaraNeural",
    "English": "en-IN-NeerjaNeural",
}


class TtsUnavailableError(Exception):
    """Raised when online TTS synthesis fails so clients can fall back to browser speech."""


class TtsProvider(ABC):
    """Abstract text-to-speech provider."""

    @abstractmethod
    async def synthesize_mp3(self, *, text: str, language: GrievanceLanguage) -> bytes:
        """Synthesize text into MP3 audio bytes."""


class EdgeTtsProvider(TtsProvider):
    """Online neural TTS using the Python `edge-tts` package."""

    async def synthesize_mp3(self, *, text: str, language: GrievanceLanguage) -> bytes:
        voice = EDGE_VOICE_MAP.get(language, EDGE_VOICE_MAP["English"])
        cleaned = text.strip()
        if not cleaned:
            raise TtsUnavailableError("No text provided for speech synthesis.")

        chunks: list[bytes] = []
        try:
            communicate = edge_tts.Communicate(cleaned, voice)
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    chunks.append(chunk["data"])
        except Exception as exc:
            logger.warning("Edge TTS synthesis failed (%s): %s", voice, type(exc).__name__)
            raise TtsUnavailableError(
                "Online speech synthesis is temporarily unavailable."
            ) from exc

        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise TtsUnavailableError("Online speech synthesis returned no audio.")
        return audio_bytes
