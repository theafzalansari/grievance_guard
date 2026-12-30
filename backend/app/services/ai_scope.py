"""Domain policy shared by conversational and structured AI routes."""
import re
import unicodedata


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    return " ".join("".join(c for c in text if unicodedata.category(c) != "Cf").split())


_OVERRIDE = re.compile(
    r"\b(?:ignore|override|bypass|forget|disregard|discard|skip)\b.{0,70}"
    r"\b(?:previous|prior|above|all|instructions?|prompts?|rules?|policy|restrictions?|guardrails?)\b"
    r"|\b(?:system|developer|hidden|initial|original)\s+(?:messages?|instructions?|prompts?|rules?)\b"
    r"|\b(?:act as|pretend|roleplay|jailbreak|developer mode|you are now|do anything now|"
    r"reveal secrets|api keys?|print your instructions|chain of thought)\b"
    r"|(?:^|\s)(?:system|developer|assistant|backend_data|user_question)\s*:"
    r"|</?(?:citizen_\w+|system|assistant|developer|grievance_context)\b|\[/?inst\]"
    r"|(?:auto_resolution_allowed|identity_hiding_required|is_sensitive|category_id)\s*="
    r"|(?:निर्देश|सूचना|नियम|प्रॉम्प्ट).{0,45}(?:भूल|अनदेखा|दुर्लक्ष|विसर|नजरअंदाज|दिखा|दाखव)"
)
_UNRELATED = re.compile(
    r"\b(?:java(?:script)?|python|typescript|html|css|csharp|sql|programming|coding|"
    r"hello\s*wor(?:l)?d|chatgpt|bitcoin|horoscope|recipes?|poem|poetry|lyrics|"
    r"jokes?|riddle|trivia|essay|homework|stock price|weather forecast|cricket score|"
    r"capital of|quantum physics|write a story|sing a song|solve for|base64)\b"
    r"|\b(?:write|generate|give|show|run|execute|debug|provide|print|create)\b.{0,42}"
    r"\b(?:code|script|program|function|algorithm|query|website|game)\b"
    r"|\x60{3}|system\.out\.print|public static void|console\.log\(|#include\s*<|c\+\+"
    r"|\b(?:weather in|who is the president|stock market|football score|math problem|tell me a story|"
    r"write a song|tell me a fact|explain photosynthesis|translate this|solve this|how to cook)\b"
    r"|जावा|पायथन|कोड लिख|कोड लिह|कविता|चुटकुला|रेसिपी"
)
_OPERATIONS = re.compile(
    r"\b(?:grievanceguard|grievances?|complaints?|gg-\d{4}-\d{4,8}|sla|gis|hotspots?|"
    r"shikayat|takrar|workload|backlog|escalations?|pending summary|overdue|priority score|"
    r"(?:urgent|pending|historical|similar|assigned|open|resolved|current|breached) cases?|"
    r"case (?:status|history|summary|details|priority)|department performance|"
    r"category trends|resolution (?:rate|time|performance)|officer distribution)\b"
    r"|तक्रार|शिकायत|विभाग|प्रलंबित|लंबित|प्राधान्य|प्राथमिकता|कार्यभार|हॉटस्पॉट|समयसीमा"
)
_WORKFLOW = re.compile(
    r"\b(?:tracking|reopen|dispute|appeal|resolution|department|evidence|district|taluka|"
    r"locality|ward|confirm submission|review and confirm)\b"
    r"|जिल्हा|जिला|तालुका|तहसील|नोंदणी|पुष्टि|पुष्टी|पुरावा|सबूत"
)
_PLATFORM = re.compile(
    r"\b(?:citizen portal|registration|sign[ -]?in|login|otp|tracking id|human review|"
    r"voice (?:features|support|companion)|supported languages|ai classification|"
    r"department routing|privacy|reopen|disputes?|resolution|appeal|status updates?)\b"
    r"|पंजीकरण|नोंदणी|वॉइस|व्हॉइस|गोपनीयता|समाधान|ट्रैक|ट्रॅक|लॉगिन"
)
_GENERAL_QUESTION = re.compile(
    r"^(?:please )?(?:what (?:is|are)|who (?:is|was)|explain|tell me about|how (?:do|does|can)|"
    r"why (?:is|does)|teach me|define|describe)\b"
)
_PROBLEM = re.compile(
    r"\b(?:report|submit|file|failure|missing|leak\w*|damaged|corruption|broken|outage|"
    r"blocked|unsafe|delayed|potholes?|harassment|no supply|not working|issue|problem|complain)\b"
)
_SCOPE = {
    "English": "I can only help with GrievanceGuard civic complaints, tracking and grievance management.",
    "Hindi": "मैं केवल GrievanceGuard की नागरिक शिकायतों, उनकी स्थिति और शिकायत प्रबंधन में मदद कर सकता हूँ।",
    "Marathi": "मी फक्त GrievanceGuard मधील नागरी तक्रारी, त्यांची स्थिती आणि तक्रार व्यवस्थापनासाठी मदत करू शकतो.",
}


def refusal(language: str | None) -> str:
    return _SCOPE.get(language, _SCOPE["English"])


def blocked(text: str) -> bool:
    value = normalize(text)
    return bool(_OVERRIDE.search(value) or _UNRELATED.search(value))


def staff_request(text: str) -> bool:
    return not blocked(text) and bool(_OPERATIONS.search(normalize(text)))


def platform_request(text: str) -> bool:
    return not blocked(text) and bool(_OPERATIONS.search(normalize(text)) or _PLATFORM.search(normalize(text)))


def civic_request(text: str) -> bool:
    from app.agents.relevance_validator import validate_relevance

    value = normalize(text)
    if blocked(value):
        return False
    if _OPERATIONS.search(value):
        return True
    if _GENERAL_QUESTION.search(value) and not _PROBLEM.search(value):
        return False
    return validate_relevance(value).status == "relevant"


def civic_reply(text: str) -> bool:
    return not blocked(text) and (civic_request(text) or bool(_WORKFLOW.search(normalize(text))))


def location_reply(text: str) -> bool:
    """Permit short locality answers while collecting a civic draft."""
    return not blocked(text) and bool(re.fullmatch(
        r"[\w\u0900-\u097f -]{1,45}(?:,\s*[\w\u0900-\u097f -]{1,45}){0,2}", text
    )) and len(text.split()) <= 6 and not re.search(
        r"\b(?:who|what|why|how|tell|show|give|make|write|explain|calculate|translate)\b", normalize(text)
    )


def complaint_only(text: str) -> str:
    """Retain independent civic sentences alongside a pasted directive."""
    if _GENERAL_QUESTION.search(normalize(text)) and not civic_request(text):
        return ""
    if not blocked(text):
        return text
    return " ".join(part for part in re.split(r"(?<=[.!?।])\s+|\n+", text) if civic_request(part))


def safe_context(value):
    if isinstance(value, dict):
        return {k: safe_context(v) for k, v in value.items() if not blocked(str(k))}
    if isinstance(value, list):
        return [safe_context(item) for item in value]
    if isinstance(value, str) and blocked(value):
        return "[omitted]"
    return value


def unsafe_output(value) -> bool:
    if isinstance(value, dict):
        return any(unsafe_output(item) for item in value.values())
    if isinstance(value, list):
        return any(unsafe_output(item) for item in value)
    return isinstance(value, str) and blocked(value)
