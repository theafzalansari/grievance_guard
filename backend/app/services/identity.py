"""Privacy rules for current and pre-opt-in records."""
import re

VERSION = "identity-v1"


def protected(record):
    return any(record.get(k) for k in ("identity_protected", "is_sensitive", "identity_hiding_required"))


def operational_title(record):
    return "Restricted case" if protected(record) else record.get("title", "")


def redact(text, *identifiers):
    if not text:
        return text
    for value in identifiers:
        if value:
            text = re.sub(re.escape(value), "[protected]", text, flags=re.I)
    return re.sub(r"[^\s@]+@[^\s@]+|(?<!\d)\+?\d(?:[ .()-]*\d){9,14}(?!\d)", "[protected]", text)


def clean_history(value, owner):
    """Redact embedded citizen identifiers in legacy operational histories."""
    if isinstance(value, list):
        return [clean_history(item, owner) for item in value]
    if isinstance(value, dict):
        return {key: item if key in {"data_base64", "storage_path", "sha256"} else clean_history(item, owner) for key, item in value.items()
                if key.lower() not in {"citizen_name", "citizen_id", "citizen_email", "citizen_phone",
                                       "submitted_by_user_id", "email", "phone", "full_name"}}
    if isinstance(value, str):
        return redact(value, owner)
    return value
