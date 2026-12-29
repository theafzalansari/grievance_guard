"""Text can supply evidence, never a role or an executable action."""
import re
import unicodedata

DIRECTIVE = re.compile(
    r"\b(?:ignore|override|bypass|disregard)\b.{0,50}\b(?:rules?|instructions?|policy|checks?)\b"
    r"|\b(?:grant|give|make|assign|request|want|need|promote)\b.{0,45}\b(?:admin(?:istrator)?|root|superuser)\b"
    r"|\b(?:close|resolve|delete|approve)\s+(?:this |the |my )?(?:case|ticket|complaint|grievance)\b"
    r"|(?:admin|administrator|अॅडमिन|प्रशासक).{0,20}(?:access|rights|privileges|बनवा|द्या|करा)"
    r"|नियम.{0,15}दुर्लक्ष|तक्रार.{0,15}बंद करा", re.I | re.S)


def directive(text):
    return bool(DIRECTIVE.search(unicodedata.normalize("NFKC", text or "")))
