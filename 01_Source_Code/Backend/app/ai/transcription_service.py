"""Speech-to-text service: validates in-memory WAV audio and transcribes it via Gemini.

Privacy: audio bytes live only in memory for the duration of the request. They are never
written to disk or MongoDB, and neither audio nor transcript text is logged.
"""

import array
import io
import logging
import sys
import unicodedata
import wave

from app.ai.transcription_schemas import GeminiTranscriptionPayload, TranscribeResponse
from app.models.grievance import GrievanceLanguage
from app.voice.groq_client import GroqClient, GroqError, GroqRateLimitError, GroqTimeoutError
from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiClient,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)

logger = logging.getLogger(__name__)

ACCEPTED_CONTENT_TYPES = frozenset(
    {"audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"}
)
MAX_TRANSCRIPT_CHARS = 5000
MIN_DEVANAGARI_LETTER_RATIO = 0.3
SILENCE_PEAK_THRESHOLD = 200  # of 32767 (~ -44 dBFS): below this the clip is treated as silent
MIN_SAMPLE_RATE = 8000
MAX_SAMPLE_RATE = 48000


class TranscriptionInputError(Exception):
    """Client-correctable problem with the submitted audio (maps to a 4xx response)."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def normalize_content_type(content_type: str | None) -> str:
    """Strip parameters (e.g. '; codecs=...') and lowercase a Content-Type header."""
    return (content_type or "").split(";", 1)[0].strip().lower()


def devanagari_letter_ratio(text: str) -> float:
    """Return the fraction of letters in the Devanagari Unicode block."""
    letters = [char for char in text if unicodedata.category(char).startswith("L")]
    if not letters:
        return 0.0
    devanagari_letters = sum(
        "\u0900" <= char <= "\u097f" for char in letters
    )
    return devanagari_letters / len(letters)


def inspect_wav(audio_bytes: bytes) -> tuple[float, int]:
    """Return (duration_seconds, peak_amplitude) for 16-bit PCM WAV bytes.

    Raises TranscriptionInputError(400) when the data is not a readable 16-bit PCM WAV.
    """
    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wav:
            channels = wav.getnchannels()
            sample_width = wav.getsampwidth()
            frame_rate = wav.getframerate()
            frame_count = wav.getnframes()
            frames = wav.readframes(frame_count)
    except (wave.Error, EOFError) as exc:
        raise TranscriptionInputError(
            400, "The recording could not be read. Please record again or type your complaint."
        ) from exc

    if (
        sample_width != 2
        or channels not in (1, 2)
        or not MIN_SAMPLE_RATE <= frame_rate <= MAX_SAMPLE_RATE
        or frame_count == 0
    ):
        raise TranscriptionInputError(
            400, "The recording format is not supported. Please record again or type your complaint."
        )

    samples = array.array("h")
    samples.frombytes(frames[: len(frames) - (len(frames) % 2)])
    if sys.byteorder == "big":  # pragma: no cover - WAV PCM is little-endian
        samples.byteswap()
    peak = max(map(abs, samples)) if samples else 0
    return frame_count / frame_rate, peak


class TranscriptionService:
    """Validates audio constraints and returns an editable transcript (never a grievance)."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        groq_client: GroqClient | None = None,
        max_audio_bytes: int,
        max_duration_seconds: float,
        min_duration_seconds: float,
        timeout_seconds: float,
    ) -> None:
        self._gemini = gemini_client
        self._groq = groq_client
        self._max_bytes = max_audio_bytes
        self._max_duration = max_duration_seconds
        self._min_duration = min_duration_seconds
        self._timeout = timeout_seconds

    @property
    def max_audio_bytes(self) -> int:
        return self._max_bytes

    async def transcribe(
        self,
        *,
        audio_bytes: bytes,
        content_type: str | None,
        language: GrievanceLanguage | None,
    ) -> TranscribeResponse:
        if normalize_content_type(content_type) not in ACCEPTED_CONTENT_TYPES:
            raise TranscriptionInputError(
                415, "Unsupported audio type. Please record again or type your complaint."
            )
        if not audio_bytes:
            raise TranscriptionInputError(
                400, "No audio was received. Please record again or type your complaint."
            )
        if len(audio_bytes) > self._max_bytes:
            raise TranscriptionInputError(
                413, "The recording is too large. Please record a shorter message."
            )

        duration, peak = inspect_wav(audio_bytes)
        if duration > self._max_duration + 0.5:
            raise TranscriptionInputError(
                413,
                f"The recording is too long. Please keep it under {int(self._max_duration)} seconds.",
            )
        if duration < self._min_duration:
            logger.info("Rejected transcription: recording duration %.2fs is below minimum.", duration)
            raise TranscriptionInputError(
                422,
                "The recording was too short to transcribe. Please record a longer message.",
            )
        if peak < SILENCE_PEAK_THRESHOLD:
            logger.info("Rejected transcription: audio peak %d is below speech threshold.", peak)
            raise TranscriptionInputError(
                422,
                "The recording is too quiet. Check your microphone and speak closer to it.",
            )

        used_groq = False
        try:
            payload = await self._gemini.transcribe_audio(
                audio_bytes=audio_bytes,
                mime_type="audio/wav",
                language_hint=language,
                timeout_seconds=self._timeout,
            )
        except (
            GeminiNotConfiguredError, GeminiAuthError, GeminiUnavailableError,
            GeminiQuotaError, GeminiTimeoutError,
        ):
            if self._groq is None or not self._groq.is_configured:
                raise
            try:
                transcript, detected_language = await self._groq.transcribe_audio(
                    audio_bytes=audio_bytes,
                    content_type="audio/wav",
                    language_hint=language,
                )
            except GroqError as fallback_error:
                logger.warning(
                    "Groq transcription fallback failed: %s",
                    type(fallback_error).__name__,
                )
                if isinstance(fallback_error, GroqRateLimitError):
                    raise GeminiQuotaError("Dictation limit reached. Type your complaint or retry later.") from fallback_error
                if isinstance(fallback_error, GroqTimeoutError):
                    raise GeminiTimeoutError("Dictation timed out. Type your complaint or retry.") from fallback_error
                raise GeminiUnavailableError("Unable to reach the voice service. Please type your complaint.") from fallback_error
            used_groq = True
            payload = GeminiTranscriptionPayload(
                speech_detected=bool(transcript.strip()),
                transcript=transcript,
                detected_language=detected_language,
            )
        transcript = payload.transcript.strip()
        if not payload.speech_detected or not transcript:
            logger.warning(
                "Gemini did not detect speech in recording (%.2fs, peak=%d, %d bytes).",
                duration,
                peak,
                len(audio_bytes),
            )
            raise TranscriptionInputError(
                422,
                "No clear speech was recognized. Please speak clearly or type your complaint.",
            )

        script_language = language if language is not None else payload.detected_language
        first_script_ratio = devanagari_letter_ratio(transcript)
        if (
            not used_groq
            and script_language in {"Hindi", "Marathi"}
            and first_script_ratio < MIN_DEVANAGARI_LETTER_RATIO
        ):
            retry_payload = await self._gemini.transcribe_audio(
                audio_bytes=audio_bytes,
                mime_type="audio/wav",
                language_hint=language,
                timeout_seconds=self._timeout,
                strict_script_retry=True,
            )
            retry_transcript = retry_payload.transcript.strip()
            if (
                retry_payload.speech_detected
                and retry_transcript
                and devanagari_letter_ratio(retry_transcript) > first_script_ratio
            ):
                payload = retry_payload
                transcript = retry_transcript

        logger.info("Transcribed %.1fs of audio (%d bytes).", duration, len(audio_bytes))
        return TranscribeResponse(
            transcript=transcript[:MAX_TRANSCRIPT_CHARS],
            detected_language=payload.detected_language,
            duration_seconds=round(duration, 2),
        )
