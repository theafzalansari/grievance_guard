"""Deterministic multilingual relevance validation before grievance classification."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

RelevanceStatus = Literal["relevant", "irrelevant", "unclear"]

_SENSITIVITY_PATTERN = re.compile(
    r"\b("
    r"harass(?:ment|ed|ing)?|assault(?:ed)?|threat(?:en|ening|ened|s)?|stalk(?:ing|ed)?|"
    r"abuse(?:d|ive)?|molest(?:ation|ed)?|violence|domestic\s+violence|rape|"
    r"child\s+(?:safety|protection|labour|labor|abuse|marriage)|"
    r"women\s+(?:safety|protection|helpline)|"
    r"unsafe\s+(?:for\s+)?(?:women|children|girls|students|residents|commuters)|"
    r"exposed\s+wire|live\s+wire|electrocution|electric\s+shock|short\s+circuit|sparking|"
    r"life\s+threatening|confidential|medical\s+negligence"
    r")\b"
    r"|(छळ|धमकी|मारहाण|अत्याचार|विनयभंग|बलात्कार|महिला\s*सुरक्षा|बाल\s*सुरक्षा|बालमजुरी|उघडी\s*तार|विजेची\s*तार|शॉक|जीवाला\s*धोका|गोपनीय"
    r"|उत्पीड़न|छेड़छाड़|हिंसा|बच्चों\s*की\s*सुरक्षा|बिजली\s*का\s*तार)",
    re.IGNORECASE,
)

_IRRELEVANT_PATTERN = re.compile(
    r"\b("
    r"song|songs|lyrics|singing|gaana|bhajan|reel|reels|tiktok|instagram|"
    r"youtube\s+short|joke|jokes|meme|memes|comedy|funny\s+video|prank|"
    r"movie|trailer|bgm|dj\s+remix|la\s+la\s+la|haha+|lol|rofl|"
    r"happy\s+birthday|subscribe\s+to\s+my\s+channel|like\s+and\s+share|cricket\s+score|"
    r"weather\s+forecast|recipe|paneer|biryani|python\s+(?:script|code|program)|"
    r"javascript|homework|microphone\s+test|audio\s+check|mic\s+check"
    r")\b"
    r"|(गाणे|गाना|गाणी|रील|रील्स|चुटकुला|विनोद|मजाक|कॉमेडी|फिल्म|शायरी)",
    re.IGNORECASE,
)

_CIVIC_KEYWORD_PATTERN = re.compile(
    r"\b("
    r"water|pipe|pipeline|leak|leaking|leakage|tap|borewell|tanker|drinking|"
    r"road|roads|pothole|potholes|footpath|sidewalk|bridge|street|highway|"
    r"streetlight|street\s*light|electricity|power|outage|transformer|wire|pole|"
    r"garbage|waste|trash|litter|dumping|sanitation|drain|drainage|sewage|gutter|"
    r"hospital|clinic|medical|doctor|medicine|health|school|college|teacher|anganwadi|"
    r"ration|pds|certificate|land|revenue|pension|scheme|welfare|subsidy|"
    r"bus|transport|agriculture|crop|canal|irrigation|veterinary|stray|dog|flood|flooding|storm|"
    r"municipal|municipality|corporation|panchayat|tehsil|ward|taluka|district|"
    r"department|officer|government|govt|civic|public\s+(?:service|toilet|park|utility)|"
    r"grievance|complaint|application|supply|waterlogging|corrupt(?:ion)?"
    r")\b"
    r"|(पाणी|जलवाहिनी|गळती|रस्ता|रस्ते|खड्डा|खड्डे|फूटपाथ|कचरा|गटार|सांडपाणी|वीज|दिवा|दिवाबत्ती|"
    r"शाळा|रुग्णालय|दवाखाना|तक्रार|प्रभाग|तांडा|तालुका|तहसील|नगरपालिका|ग्रामपंचायत|रेशन|प्रमाणपत्र|पूर|शेती|कालवा|बांधकाम|"
    r"पानी|जल|पाइप|सड़क|गड्ढा|गड्ढे|नाली|कचरा|बिजली|खंभा|अस्पताल|स्कूल|शिकायत|राशन|प्रमाण\s*पत्र|तहसील|नगर\s*निगम|बाढ़|सिंचाई|लीकेज)",
    re.IGNORECASE,
)

_HELP_OR_PROBLEM_INTENT_PATTERN = re.compile(
    r"\b("
    r"problem|issue|help|wrong|broken|damaged|delayed|pending|stuck|blocked|dirty|closed|urgent|fix|resolve"
    r")\b"
    r"|(समस्या|मदत|दिक्कत|परेशानी|मदद|खराब|बंद|अडकले|लंबित)",
    re.IGNORECASE,
)

_VAGUE_FILLER_WORDS: frozenset[str] = frozenset(
    {
        "please",
        "help",
        "me",
        "us",
        "here",
        "there",
        "problem",
        "issue",
        "something",
        "wrong",
        "fix",
        "this",
        "that",
        "soon",
        "urgent",
        "urgently",
        "since",
        "yesterday",
        "today",
        "sir",
        "madam",
        "need",
        "facing",
        "some",
        "very",
        "bad",
        "समस्या",
        "आहे",
        "मदत",
        "करा",
        "कृपया",
        "कुछ",
        "करें",
        "है",
    }
)


@dataclass(frozen=True)
class RelevanceAssessment:
    """Result of pre-classification relevance validation."""

    status: RelevanceStatus
    reason: str
    clarification_questions: list[str] = field(default_factory=list)


def has_sensitivity_indicators(text: str) -> bool:
    """Detect deterministic safety/sensitivity cues without rejecting brief reports."""
    return bool(_SENSITIVITY_PATTERN.search(text))


def _meaningful_tokens(text: str) -> list[str]:
    return re.findall(r"[\w\u0900-\u097F]+", text, flags=re.UNICODE)


def _looks_like_gibberish(text: str, tokens: list[str]) -> bool:
    if not tokens:
        return True
    if all(tok.isdigit() for tok in tokens):
        return True
    stripped = text.strip().lower()
    if re.fullmatch(r"https?://\S+", stripped):
        return True
    unique_lower = {tok.lower() for tok in tokens}
    if len(tokens) >= 2 and len(unique_lower) == 1:
        return True
    if len(tokens) <= 2 and all(
        re.fullmatch(r"[bcdfghjklmnpqrstvwxz]{5,}", tok.lower())
        for tok in tokens
    ):
        return True
    return False


def validate_relevance(text: str) -> RelevanceAssessment:
    """Classify input as relevant, clearly irrelevant, or unclear/insufficient."""
    cleaned = text.strip()
    if not cleaned:
        return RelevanceAssessment(
            status="unclear",
            reason="Empty input cannot be classified.",
            clarification_questions=[
                "Please describe the civic issue or public service problem you are experiencing."
            ],
        )

    # Sensitive/safety complaints must never be rejected as irrelevant even if brief.
    if has_sensitivity_indicators(cleaned):
        return RelevanceAssessment(
            status="relevant",
            reason="Potential safety or sensitive concern detected; proceeding to classification.",
        )

    has_civic_signal = bool(_CIVIC_KEYWORD_PATTERN.search(cleaned))
    has_irrelevant_signal = bool(_IRRELEVANT_PATTERN.search(cleaned))
    tokens = _meaningful_tokens(cleaned)

    if has_irrelevant_signal and not has_civic_signal:
        return RelevanceAssessment(
            status="irrelevant",
            reason=(
                "Your input appears unrelated to civic grievances (such as entertainment, "
                "casual chat, or general queries). Please submit a civic issue and try again."
            ),
        )

    if _looks_like_gibberish(cleaned, tokens):
        return RelevanceAssessment(
            status="irrelevant",
            reason=(
                "We could not recognize a civic complaint in that message. "
                "Please describe the civic issue clearly and try again."
            ),
        )

    if has_civic_signal:
        # Very brief civic fragments (e.g. just "water" or "road issue") need clarification
        if len(tokens) <= 2 and len(cleaned) < 20:
            return RelevanceAssessment(
                status="unclear",
                reason="More details are needed to understand your civic complaint.",
                clarification_questions=[
                    "Could you describe the specific civic issue you are facing?",
                    "Roughly how long has this problem been ongoing, and which service or area is affected?",
                ],
            )
        return RelevanceAssessment(
            status="relevant",
            reason="Civic grievance context detected.",
        )

    # No explicit civic keyword: clarify only if the citizen expressed a problem/help intent;
    # ordinary non-civic sentences (weather, greetings, recipes, random text) are rejected politely.
    non_filler_tokens = [tok for tok in tokens if tok.lower() not in _VAGUE_FILLER_WORDS]
    has_problem_or_help_intent = bool(_HELP_OR_PROBLEM_INTENT_PATTERN.search(cleaned))
    if has_problem_or_help_intent and (len(non_filler_tokens) < 4 or len(tokens) < 12):
        return RelevanceAssessment(
            status="unclear",
            reason="Your message is too brief or unclear to identify a specific civic grievance.",
            clarification_questions=[
                "Could you please explain what public service or civic problem needs attention?",
                "Which department service or broad area is affected (optional for sensitive matters)?",
            ],
        )

    return RelevanceAssessment(
        status="irrelevant",
        reason=(
            "Your input does not describe a civic grievance or public service issue. "
            "Please describe the civic problem you are facing and try again."
        ),
    )
