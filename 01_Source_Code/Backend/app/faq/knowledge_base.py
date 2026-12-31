"""Curated multilingual FAQ knowledge base (EN / HI / MR) for GrievanceGuard homepage."""

from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Literal

FaqLanguage = Literal["en", "hi", "mr"]

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_GRIEVANCE_ID_RE = re.compile(r"\bGG-\d{4}-\d+\b", re.IGNORECASE)

_MARATHI_HINTS = {
    "तक्रार",
    "तक्रारी",
    "कसे",
    "करावे",
    "आहे",
    "आहेत",
    "नाही",
    "माहिती",
    "नोंदणी",
    "निराकरण",
    "विभाग",
    "खाते",
    "कृपया",
    "किंवा",
    "मदत",
    "तुम्ही",
    "माझी",
    "माझा",
    "लॉगिन",
    "पुष्टी",
}

_HINDI_HINTS = {
    "शिकायत",
    "कैसे",
    "करें",
    "है",
    "हैं",
    "नहीं",
    "जानकारी",
    "पंजीकरण",
    "समाधान",
    "विभाग",
    "खाता",
    "कृपया",
    "या",
    "मदद",
    "आप",
    "मेरी",
    "मेरा",
    "लॉगिन",
    "पुष्टि",
}

_OUT_OF_SCOPE_PATTERNS = (
    re.compile(r"\b(check|status|update|close|delete|modify|edit|assign|reassign|transfer)\b.*\b(grievance|complaint|ticket|case|record|department|officer)\b", re.I),
    re.compile(r"\b(my|his|her|citizen)\b.*\b(phone|email|address|aadhaar|pan|password|otp|token|pii|private|personal)\b", re.I),
    re.compile(r"\b(exact|specific|guarantee|promise)\b.*\b(date|time|day|deadline|resolve|resolved)\b", re.I),
    re.compile(r"\b(weather|stock|crypto|cricket|recipe|movie|joke|poem|write code|python|javascript)\b", re.I),
)


@dataclass(frozen=True)
class FaqEntry:
    id: str
    keywords: tuple[str, ...]
    title: dict[FaqLanguage, str]
    answer: dict[FaqLanguage, str]


@dataclass(frozen=True)
class FaqMatch:
    entry: FaqEntry
    score: int


FAQ_ENTRIES: tuple[FaqEntry, ...] = (
    FaqEntry(
        id="how_it_works",
        keywords=(
            "how",
            "work",
            "works",
            "platform",
            "grievanceguard",
            "overview",
            "process",
            "workflow",
            "काम",
            "कसे",
            "कैसे",
            "प्रक्रिया",
        ),
        title={
            "en": "How does GrievanceGuard work?",
            "hi": "GrievanceGuard कैसे काम करता है?",
            "mr": "GrievanceGuard कसे काम करते?",
        },
        answer={
            "en": (
                "GrievanceGuard guides a citizen complaint from intake to verified closure: "
                "you submit in Marathi, Hindi, or English (by text or voice), AI structures the details "
                "and checks deterministic policy rules, the case is routed to the responsible department "
                "with SLA tracking, and final closure requires citizen confirmation."
            ),
            "hi": (
                "GrievanceGuard शिकायत दर्ज होने से लेकर सत्यापित समाधान तक पूरी प्रक्रिया संभालता है: "
                "आप मराठी, हिंदी या अंग्रेज़ी में (टेक्स्ट या आवाज़ से) शिकायत दर्ज करते हैं, AI विवरण को व्यवस्थित कर "
                "निर्धारित नीति नियमों की जांच करता है, मामला SLA ट्रैकिंग के साथ संबंधित विभाग को भेजा जाता है, "
                "और अंतिम बंद करने के लिए नागरिक की पुष्टि आवश्यक होती है।"
            ),
            "mr": (
                "GrievanceGuard तक्रार नोंदणीपासून सत्यापित निराकरणापर्यंत संपूर्ण प्रक्रिया सांभाळते: "
                "तुम्ही मराठी, हिंदी किंवा इंग्रजीमध्ये (मजकूर किंवा आवाजाद्वारे) तक्रार नोंदवता, AI तपशील सुसंगत करून "
                "निश्चित धोरण नियम तपासते, प्रकरण SLA ट्रॅकिंगसह संबंधित विभागाकडे पाठवले जाते, "
                "आणि अंतिम बंद करण्यासाठी नागरिकाची पुष्टी आवश्यक असते."
            ),
        },
    ),
    FaqEntry(
        id="submit_grievance",
        keywords=(
            "submit",
            "file",
            "report",
            "lodge",
            "complaint",
            "grievance",
            "photo",
            "evidence",
            "दर्ज",
            "शिकायत",
            "तक्रार",
            "नोंदवा",
            "फोटो",
        ),
        title={
            "en": "How do citizens submit a grievance?",
            "hi": "नागरिक शिकायत कैसे दर्ज कर सकते हैं?",
            "mr": "नागरिक तक्रार कशी नोंदवू शकतात?",
        },
        answer={
            "en": (
                "Sign in to the Citizen Portal, open Submit Grievance, and describe your issue in "
                "Marathi, Hindi, or English using text or the Voice Companion. Review the structured "
                "category, location, and optional supporting photos before confirming submission to receive a tracking ID."
            ),
            "hi": (
                "नागरिक पोर्टल में साइन इन करें, 'शिकायत दर्ज करें' खोलें, और टेक्स्ट या वॉइस कंपैनियन के माध्यम से "
                "मराठी, हिंदी या अंग्रेज़ी में अपनी समस्या बताएं। सबमिट की पुष्टि करने से पहले श्रेणी, स्थान और वैकल्पिक फोटो "
                "की समीक्षा करें ताकि आपको ट्रैकिंग आईडी मिल सके।"
            ),
            "mr": (
                "नागरिक पोर्टलमध्ये साइन इन करा, 'तक्रार नोंदवा' उघडा आणि मजकूर किंवा व्हॉइस कंपॅनियनद्वारे "
                "मराठी, हिंदी किंवा इंग्रजीमध्ये तुमची समस्या सांगा. सबमिट करण्यापूर्वी श्रेणी, ठिकाण आणि ऐच्छिक फोटो "
                "तपासा; त्यानंतर तुम्हाला ट्रॅकिंग आयडी मिळेल."
            ),
        },
    ),
    FaqEntry(
        id="registration_signin",
        keywords=(
            "register",
            "registration",
            "signup",
            "sign in",
            "login",
            "account",
            "otp",
            "password",
            "portal",
            "लॉगिन",
            "पंजीकरण",
            "नोंदणी",
            "खाते",
            "ओटीपी",
        ),
        title={
            "en": "How do registration and sign-in work?",
            "hi": "पंजीकरण और साइन-इन कैसे काम करते हैं?",
            "mr": "नोंदणी आणि साइन-इन कसे काम करतात?",
        },
        answer={
            "en": (
                "Citizens create an account via Register as Citizen with email OTP verification before signing in. "
                "GrievanceGuard provides separate portals for Citizens, Staff (officers and department users), "
                "and Administrators, with secure password recovery if you forget your password."
            ),
            "hi": (
                "नागरिक 'नागरिक पंजीकरण' के माध्यम से ईमेल OTP सत्यापन पूरा करके खाता बनाते हैं और फिर साइन इन करते हैं। "
                "GrievanceGuard में नागरिकों, स्टाफ (अधिकारी व विभाग उपयोगकर्ता) और प्रशासकों के लिए अलग पोर्टल हैं, "
                "तथा पासवर्ड भूलने पर सुरक्षित रीसेट सुविधा उपलब्ध है।"
            ),
            "mr": (
                "नागरिक 'नागरिक नोंदणी' द्वारे ईमेल OTP पडताळणी पूर्ण करून खाते तयार करतात आणि नंतर साइन इन करतात. "
                "GrievanceGuard मध्ये नागरिक, कर्मचारी (अधिकारी आणि विभाग वापरकर्ते) आणि प्रशासकांसाठी स्वतंत्र पोर्टल आहेत, "
                "तसेच पासवर्ड विसरल्यास सुरक्षित रीसेट सुविधा उपलब्ध आहे."
            ),
        },
    ),
    FaqEntry(
        id="grievance_tracking",
        keywords=(
            "track",
            "tracking",
            "status",
            "id",
            "progress",
            "timeline",
            "ट्रैक",
            "स्थिति",
            "ट्रॅक",
            "स्थिती",
            "प्रगती",
        ),
        title={
            "en": "How can I track a submitted grievance?",
            "hi": "दर्ज की गई शिकायत को कैसे ट्रैक करें?",
            "mr": "नोंदवलेली तक्रार कशी ट्रॅक करावी?",
        },
        answer={
            "en": (
                "Every submitted grievance receives a unique tracking ID (such as GG-YYYY-NNNNNN). "
                "You can view stage-by-stage progress on the public Track Grievance page or inside your "
                "Citizen Portal workspace, including department assignment and SLA status."
            ),
            "hi": (
                "हर दर्ज शिकायत को एक विशिष्ट ट्रैकिंग आईडी (जैसे GG-YYYY-NNNNNN) मिलती है। "
                "आप सार्वजनिक 'शिकायत ट्रैक करें' पेज या अपने नागरिक पोर्टल डैशबोर्ड पर विभाग आवंटन और "
                "SLA स्थिति सहित चरण-दर-चरण प्रगति देख सकते हैं।"
            ),
            "mr": (
                "प्रत्येक नोंदवलेल्या तक्रारीला एक स्वतंत्र ट्रॅकिंग आयडी (उदा. GG-YYYY-NNNNNN) मिळतो. "
                "तुम्ही सार्वजनिक 'तक्रार ट्रॅक करा' पानावर किंवा तुमच्या नागरिक पोर्टलमध्ये विभाग नेमणूक आणि "
                "SLA स्थितीसह टप्प्याटप्प्याने प्रगती पाहू शकता."
            ),
        },
    ),
    FaqEntry(
        id="languages_voice",
        keywords=(
            "language",
            "languages",
            "marathi",
            "hindi",
            "english",
            "voice",
            "mic",
            "speech",
            "audio",
            "speak",
            "भाषा",
            "मराठी",
            "हिंदी",
            "आवाज़",
            "आवाज",
        ),
        title={
            "en": "Which languages and voice features are supported?",
            "hi": "कौन-सी भाषाएँ और वॉइस सुविधाएँ उपलब्ध हैं?",
            "mr": "कोणत्या भाषा आणि व्हॉइस सुविधा उपलब्ध आहेत?",
        },
        answer={
            "en": (
                "The entire platform supports Marathi, Hindi, and English. Citizens can switch interface language "
                "at any time and use the multilingual Voice Companion to speak their complaint, review the "
                "transcribed text, and hear guided prompts."
            ),
            "hi": (
                "पूरा प्लेटफ़ॉर्म मराठी, हिंदी और अंग्रेज़ी का समर्थन करता है। नागरिक कभी भी भाषा बदल सकते हैं "
                "और बहुभाषी वॉइस कंपैनियन की मदद से बोलकर शिकायत दर्ज कर सकते हैं, ट्रांसक्रिप्ट जांच सकते हैं "
                "और ऑडियो मार्गदर्शन सुन सकते हैं।"
            ),
            "mr": (
                "संपूर्ण प्लॅटफॉर्म मराठी, हिंदी आणि इंग्रजी भाषांना समर्थन देतो. नागरिक कधीही भाषा बदलू शकतात "
                "आणि बहुभाषिक व्हॉइस कंपॅनियन वापरून बोलून तक्रार मांडू शकतात, मजकूर तपासू शकतात "
                "आणि मार्गदर्शक आवाज ऐकू शकतात."
            ),
        },
    ),
    FaqEntry(
        id="ai_classification_routing",
        keywords=(
            "ai",
            "classify",
            "classification",
            "route",
            "routing",
            "department",
            "rag",
            "precedent",
            "वर्गीकरण",
            "विभाग",
            "राउटिंग",
        ),
        title={
            "en": "How do AI classification and department routing work?",
            "hi": "AI वर्गीकरण और विभाग राउटिंग कैसे काम करते हैं?",
            "mr": "AI वर्गीकरण आणि विभाग राउटिंग कसे काम करतात?",
        },
        answer={
            "en": (
                "AI analyzes the complaint text to suggest a category from the authoritative category master, "
                "retrieves similar historical precedents, and pairs them with deterministic policy rules "
                "to route the grievance to the responsible civic department."
            ),
            "hi": (
                "AI शिकायत के विवरण का विश्लेषण करके अधिकृत श्रेणी मास्टर से उपयुक्त श्रेणी सुझाता है, "
                "मिलते-जुलते पुराने मामले खोजता है, और निर्धारित नीति नियमों के साथ मिलाकर शिकायत को "
                "संबंधित नागरिक विभाग को भेजता है।"
            ),
            "mr": (
                "AI तक्रारीच्या मजकुराचे विश्लेषण करून अधिकृत श्रेणी सूचीमधून योग्य श्रेणी सुचवते, "
                "समान जुनी प्रकरणे शोधते आणि निश्चित धोरण नियमांच्या आधारे तक्रार संबंधित "
                "नागरी विभागाकडे पाठवते."
            ),
        },
    ),
    FaqEntry(
        id="human_review_sensitive",
        keywords=(
            "human",
            "officer",
            "review",
            "sensitive",
            "policy",
            "auto",
            "close",
            "oversight",
            "संवेदनशील",
            "अधिकारी",
            "समीक्षा",
            "पडताळणी",
        ),
        title={
            "en": "Can AI close sensitive grievances automatically?",
            "hi": "क्या AI संवेदनशील शिकायतों को अपने आप बंद कर सकता है?",
            "mr": "AI संवेदनशील तक्रारी आपोआप बंद करू शकते का?",
        },
        answer={
            "en": (
                "No. Sensitive grievances and high-impact cases are protected by deterministic policy rules "
                "that mandate human officer review. Officers and department teams retain final decision authority."
            ),
            "hi": (
                "नहीं। संवेदनशील और गंभीर मामलों की सुरक्षा के लिए निर्धारित नीति नियम लागू होते हैं, "
                "जो मानव अधिकारी की समीक्षा अनिवार्य बनाते हैं। अंतिम निर्णय का अधिकार अधिकारियों के पास ही रहता है।"
            ),
            "mr": (
                "नाही. संवेदनशील आणि गंभीर प्रकरणांच्या संरक्षणासाठी निश्चित धोरण नियम लागू असतात, "
                "जे मानवी अधिकाऱ्याची पडताळणी अनिवार्य करतात. अंतिम निर्णयाचा अधिकार अधिकाऱ्यांकडेच राहतो."
            ),
        },
    ),
    FaqEntry(
        id="sla_monitoring",
        keywords=(
            "sla",
            "deadline",
            "escalation",
            "escalate",
            "delay",
            "overdue",
            "breach",
            "priority",
            "समयसीमा",
            "विलंब",
            "मुदत",
            "उशीर",
        ),
        title={
            "en": "How do SLA monitoring and escalation work?",
            "hi": "SLA निगरानी और एस्केलेशन कैसे काम करते हैं?",
            "mr": "SLA देखरेख आणि एस्केलेशन कसे काम करतात?",
        },
        answer={
            "en": (
                "Each grievance category carries an authoritative SLA target in days. GrievanceGuard tracks "
                "ON_TRACK, AT_RISK, and BREACHED states, uses historical patterns to flag breach risk early, "
                "and triggers in-app escalation alerts for officers and administrators."
            ),
            "hi": (
                "प्रत्येक शिकायत श्रेणी की एक निर्धारित SLA समयसीमा होती है। GrievanceGuard ON_TRACK, AT_RISK "
                "और BREACHED स्थितियों को ट्रैक करता है, ऐतिहासिक पैटर्न से समयसीमा चूकने का जोखिम पहले पहचानता है, "
                "और अधिकारियों व प्रशासकों को इन-ऐप एस्केलेशन अलर्ट भेजता है।"
            ),
            "mr": (
                "प्रत्येक तक्रार श्रेणीसाठी निश्चित SLA मुदत असते. GrievanceGuard ON_TRACK, AT_RISK "
                "आणि BREACHED स्थितीवर लक्ष ठेवते, ऐतिहासिक नमुन्यांवरून मुदतभंगाचा धोका आधी ओळखते "
                "आणि अधिकाऱ्यांना व प्रशासकांना इन-अॅप एस्केलेशन सूचना पाठवते."
            ),
        },
    ),
    FaqEntry(
        id="citizen_confirmation_dispute",
        keywords=(
            "confirm",
            "confirmation",
            "dispute",
            "reopen",
            "satisfied",
            "resolve",
            "resolution",
            "पुष्टि",
            "विवाद",
            "पुन्हा",
            "पुष्टी",
            "असमाधानी",
        ),
        title={
            "en": "What happens if a citizen is not satisfied with a resolution?",
            "hi": "यदि नागरिक समाधान से संतुष्ट न हो तो क्या होता है?",
            "mr": "नागरिक समाधानावर समाधानी नसेल तर काय होते?",
        },
        answer={
            "en": (
                "When an officer proposes a resolution, the grievance enters Pending Citizen Confirmation. "
                "The citizen can either confirm closure or raise a dispute with a reason, which automatically "
                "reopens the case and alerts the responsible staff."
            ),
            "hi": (
                "जब अधिकारी समाधान प्रस्तावित करता है, तो शिकायत 'नागरिक पुष्टि लंबित' स्थिति में जाती है। "
                "नागरिक या तो समाधान की पुष्टि कर सकता है या कारण सहित विवाद दर्ज कर सकता है, "
                "जिससे मामला स्वतः पुनः खुल जाता है और संबंधित स्टाफ को सूचना मिलती है।"
            ),
            "mr": (
                "अधिकाऱ्याने निराकरण सुचवल्यावर तक्रार 'नागरिक पुष्टी प्रलंबित' स्थितीत जाते. "
                "नागरिक समाधानाची पुष्टी करू शकतो किंवा कारणासह आक्षेप नोंदवू शकतो; त्यामुळे प्रकरण "
                "आपोआप पुन्हा उघडले जाते आणि संबंधित कर्मचाऱ्यांना सूचना मिळते."
            ),
        },
    ),
    FaqEntry(
        id="department_progress",
        keywords=(
            "action",
            "plan",
            "officer",
            "department",
            "assign",
            "progress",
            "remarks",
            "कार्रवाई",
            "प्रगति",
            "कार्यवाही",
            "प्रगती",
        ),
        title={
            "en": "How do departments act on assigned grievances?",
            "hi": "विभाग आवंटित शिकायतों पर कार्रवाई कैसे करते हैं?",
            "mr": "विभाग नेमलेल्या तक्रारींवर कार्यवाही कशी करतात?",
        },
        answer={
            "en": (
                "Authorized officers and department teams review case evidence, historical precedents, and SLA "
                "priority in their dedicated workspaces, record status updates and action remarks, and submit "
                "resolution details for citizen verification."
            ),
            "hi": (
                "अधिकृत अधिकारी और विभाग टीमें अपने समर्पित कार्यक्षेत्र में साक्ष्य, पुराने मामले और SLA प्राथमिकता "
                "देखती हैं, स्थिति अपडेट व कार्रवाई टिप्पणियाँ दर्ज करती हैं, और नागरिक सत्यापन के लिए समाधान विवरण प्रस्तुत करती हैं।"
            ),
            "mr": (
                "अधिकृत अधिकारी आणि विभाग पथके त्यांच्या स्वतंत्र कार्यक्षेत्रात पुरावे, जुनी प्रकरणे आणि SLA प्राधान्य "
                "पाहतात, स्थिती अद्यतने व कार्यवाही नोंदी लिहितात आणि नागरिक पडताळणीसाठी निराकरण तपशील सादर करतात."
            ),
        },
    ),
    FaqEntry(
        id="privacy_accountability",
        keywords=(
            "privacy",
            "security",
            "audit",
            "accountability",
            "data",
            "glass",
            "explain",
            "safe",
            "गोपनीयता",
            "सुरक्षा",
            "ऑडिट",
            "उत्तरदायित्व",
        ),
        title={
            "en": "How are privacy, security, and accountability enforced?",
            "hi": "गोपनीयता, सुरक्षा और जवाबदेही कैसे सुनिश्चित की जाती है?",
            "mr": "गोपनीयता, सुरक्षा आणि उत्तरदायित्व कसे सुनिश्चित केले जाते?",
        },
        answer={
            "en": (
                "GrievanceGuard enforces role-based access control, HttpOnly cookie sessions with CSRF protection, "
                "and immutable audit logs for both human and AI_SYSTEM actions, giving administrators and staff "
                "glass-box explainability without exposing citizen PII."
            ),
            "hi": (
                "GrievanceGuard भूमिका-आधारित एक्सेस कंट्रोल, CSRF सुरक्षा वाले HttpOnly कुकी सत्र, "
                "और मानव व AI_SYSTEM दोनों कार्रवाइयों के लिए अपरिवर्तनीय ऑडिट लॉग लागू करता है, जिससे नागरिक PII "
                "उजागर किए बिना पारदर्शी जवाबदेही मिलती है।"
            ),
            "mr": (
                "GrievanceGuard भूमिका-आधारित प्रवेश नियंत्रण, CSRF संरक्षणासह HttpOnly कुकी सत्रे "
                "आणि मानवी तसेच AI_SYSTEM दोन्ही कृतींसाठी अपरिवर्तनीय ऑडिट नोंदी लागू करते, ज्यामुळे नागरिकांची "
                "वैयक्तिक माहिती उघड न करता पारदर्शक उत्तरदायित्व मिळते."
            ),
        },
    ),
)

_OUT_OF_SCOPE_MESSAGE: dict[FaqLanguage, str] = {
    "en": (
        "I am the GrievanceGuard Homepage FAQ Assistant. I can only answer general questions about how "
        "GrievanceGuard works (submitting grievances, registration, tracking, Marathi/Hindi/English voice support, "
        "AI routing, human review, SLA monitoring, citizen confirmation, and privacy). I cannot look up private "
        "cases, change records, or promise exact resolution dates."
    ),
    "hi": (
        "मैं GrievanceGuard होमपेज FAQ सहायक हूँ। मैं केवल इस प्लेटफ़ॉर्म के कामकाज (शिकायत दर्ज करना, पंजीकरण, "
        "ट्रैकिंग, मराठी/हिंदी/अंग्रेज़ी वॉइस सहायता, AI राउटिंग, मानव समीक्षा, SLA निगरानी, नागरिक पुष्टि और गोपनीयता) "
        "से जुड़े सामान्य प्रश्नों के उत्तर दे सकता हूँ। मैं व्यक्तिगत मामले नहीं देख सकता, रिकॉर्ड नहीं बदल सकता "
        "और सटीक समाधान तिथि का वादा नहीं कर सकता।"
    ),
    "mr": (
        "मी GrievanceGuard मुख्यपृष्ठ FAQ सहाय्यक आहे. मी फक्त प्लॅटफॉर्म कसे काम करते (तक्रार नोंदणी, खाते नोंदणी, "
        "ट्रॅकिंग, मराठी/हिंदी/इंग्रजी व्हॉइस मदत, AI राउटिंग, मानवी पडताळणी, SLA देखरेख, नागरिक पुष्टी आणि गोपनीयता) "
        "याबाबतच्या सामान्य प्रश्नांची उत्तरे देऊ शकतो. मी वैयक्तिक तक्रारी तपासू शकत नाही, नोंदी बदलू शकत नाही "
        "किंवा निश्चित निराकरण तारीख देऊ शकत नाही."
    ),
}


def detect_faq_language(text: str, requested: str | None = "auto") -> FaqLanguage:
    """Detect EN/HI/MR from text when requested == 'auto', or honor explicit selection."""
    if requested in ("en", "hi", "mr"):
        return requested  # type: ignore[return-value]

    cleaned = (text or "").strip()
    if not cleaned or not _DEVANAGARI_RE.search(cleaned):
        return "en"

    tokens = set(re.findall(r"[\u0900-\u097F]+", cleaned))
    mr_hits = len(tokens & _MARATHI_HINTS)
    hi_hits = len(tokens & _HINDI_HINTS)
    if mr_hits > hi_hits:
        return "mr"
    if hi_hits > mr_hits:
        return "hi"
    # Distinguish common Marathi/Hindi characters if tied
    if "ळ" in cleaned or "ऱ" in cleaned:
        return "mr"
    return "hi"


def is_out_of_scope_query(question: str) -> bool:
    """Return True when the user asks for private record lookup, mutation, date promises, or off-topic chat."""
    text = (question or "").strip()
    if not text:
        return True
    if _GRIEVANCE_ID_RE.search(text):
        return True
    return any(pattern.search(text) for pattern in _OUT_OF_SCOPE_PATTERNS)


def match_faq_items(question: str, *, top_k: int = 3) -> list[FaqMatch]:
    """Score curated FAQ entries against the user question across EN/HI/MR."""
    normalized = (question or "").lower().strip()
    if not normalized:
        return []

    query_tokens = set(re.findall(r"[a-z0-9\u0900-\u097F]{2,}", normalized))
    matches: list[FaqMatch] = []

    for entry in FAQ_ENTRIES:
        score = 0
        for kw in entry.keywords:
            if kw in normalized:
                score += 3
        for lang in ("en", "hi", "mr"):
            title_tokens = set(re.findall(r"[a-z0-9\u0900-\u097F]{2,}", entry.title[lang].lower()))
            overlap = len(query_tokens & title_tokens)
            score += overlap * 2
        if score > 0:
            matches.append(FaqMatch(entry=entry, score=score))

    matches.sort(key=lambda item: item.score, reverse=True)
    return matches[:top_k]


def get_out_of_scope_message(lang: FaqLanguage) -> str:
    return _OUT_OF_SCOPE_MESSAGE[lang]


def get_suggested_questions(lang: FaqLanguage, exclude_ids: set[str] | None = None, limit: int = 3) -> list[str]:
    excluded = exclude_ids or set()
    suggestions: list[str] = []
    for entry in FAQ_ENTRIES:
        if entry.id in excluded:
            continue
        suggestions.append(entry.title[lang])
        if len(suggestions) >= limit:
            break
    return suggestions
