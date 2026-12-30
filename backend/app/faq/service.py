"""FAQ-only Groq-grounded assistant service with deterministic predefined fallback."""

from __future__ import annotations

import logging
from app.services import ai_scope
from typing import Literal

from pydantic import BaseModel, Field

from app.faq.knowledge_base import (
    FaqLanguage,
    detect_faq_language,
    get_out_of_scope_message,
    get_suggested_questions,
    is_out_of_scope_query,
    match_faq_items,
)
from app.voice.groq_client import GroqClient, GroqError

logger = logging.getLogger(__name__)

_LANG_NAMES: dict[FaqLanguage, str] = {
    "en": "English",
    "hi": "Hindi (Devanagari)",
    "mr": "Marathi (Devanagari)",
}


class FaqAskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)
    language: Literal["auto", "en", "hi", "mr"] = "auto"


class FaqAskResponse(BaseModel):
    answer: str
    detected_language: FaqLanguage
    matched_faq_ids: list[str]
    suggested_questions: list[str]
    source: Literal["groq_grounded", "predefined_fallback", "out_of_scope"]
    used_groq: bool


class FaqAssistantService:
    """Answers homepage FAQ questions using curated KB + optional Groq grounding."""

    def __init__(self, *, groq_client: GroqClient | None) -> None:
        self._groq = groq_client

    async def answer_question(self, payload: FaqAskRequest) -> FaqAskResponse:
        question = payload.question.strip()
        lang = detect_faq_language(question, payload.language)

        if not ai_scope.platform_request(question) or is_out_of_scope_query(question):
            return FaqAskResponse(
                answer=get_out_of_scope_message(lang),
                detected_language=lang,
                matched_faq_ids=[],
                suggested_questions=get_suggested_questions(lang, limit=3),
                source="out_of_scope",
                used_groq=False,
            )

        matches = match_faq_items(question, top_k=3)
        if not matches:
            return FaqAskResponse(
                answer=get_out_of_scope_message(lang),
                detected_language=lang,
                matched_faq_ids=[],
                suggested_questions=get_suggested_questions(lang, limit=3),
                source="out_of_scope",
                used_groq=False,
            )

        top_entry = matches[0].entry
        matched_ids = [m.entry.id for m in matches]
        suggestions = get_suggested_questions(lang, exclude_ids={top_entry.id}, limit=3)
        fallback_answer = top_entry.answer[lang]

        if self._groq is None or not self._groq.is_configured:
            return FaqAskResponse(
                answer=fallback_answer,
                detected_language=lang,
                matched_faq_ids=matched_ids,
                suggested_questions=suggestions,
                source="predefined_fallback",
                used_groq=False,
            )

        context_blocks = "\n\n".join(
            f"[{m.entry.id}] {m.entry.title[lang]}\n{m.entry.answer[lang]}"
            for m in matches
        )
        system_prompt = (
            "You are the GrievanceGuard Homepage FAQ Assistant. "
            "Answer ONLY using the provided FAQ Context below. "
            "Do NOT invent capabilities, SLA days, policies, or contact details. "
            "Do NOT look up or reference individual grievance records, citizen PII, or specific resolution dates. "
            f"Respond concisely (2-4 sentences) in {_LANG_NAMES[lang]}. "
            'Return strict JSON: {"answer": "<your concise grounded answer>", "grounded": true}.'
        )
        user_prompt = f"FAQ Context:\n{context_blocks}\n\nSelected FAQ:\n{top_entry.title[lang]}"

        try:
            result = await self._groq.chat_json(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.1,
                max_tokens=320,
            )
            grounded = result.get("grounded", False)
            raw_answer = str(result.get("answer") or "").strip()
            if grounded is not True or len(raw_answer) < 12 or not ai_scope.civic_reply(raw_answer):
                return FaqAskResponse(
                    answer=fallback_answer,
                    detected_language=lang,
                    matched_faq_ids=matched_ids,
                    suggested_questions=suggestions,
                    source="predefined_fallback",
                    used_groq=False,
                )
            return FaqAskResponse(
                answer=raw_answer,
                detected_language=lang,
                matched_faq_ids=matched_ids,
                suggested_questions=suggestions,
                source="groq_grounded",
                used_groq=True,
            )
        except GroqError as exc:
            logger.info("FAQ assistant fell back to curated KB (%s)", type(exc).__name__)
        except Exception as exc:
            logger.warning("Unexpected FAQ Groq error; using fallback (%s)", type(exc).__name__)

        return FaqAskResponse(
            answer=fallback_answer,
            detected_language=lang,
            matched_faq_ids=matched_ids,
            suggested_questions=suggestions,
            source="predefined_fallback",
            used_groq=False,
        )
