"""Feature 7 location and issue guards. No complaint content goes into the reference."""
import base64
import hashlib
import hmac
import json
import re
import time
import unicodedata

from app.policies.analysis_token import _get_signing_key


REFERENCE_LENGTH = 54  # ten-digit Unix timestamp and base64-encoded SHA-256 MAC


def normalize(value):
    text = unicodedata.normalize("NFKC", value or "").casefold()
    words = "".join(" " if unicodedata.category(c)[0] in "PS" else c for c in text).split()
    aliases = {"rd": "road", "st": "street", "ln": "lane", "ave": "avenue",
               "blvd": "boulevard", "nagar": "नगर", "rasta": "रस्ता"}
    return " ".join(aliases.get(word, word) for word in words)


def same_place(left, right):
    specific = False
    for key in ("district", "taluka", "village_or_city", "locality", "area", "street"):
        a, b = normalize(left.get(key)), normalize(right.get(key))
        if key in ("district", "taluka") and not (a and b):
            return False
        if a and b:
            if key in ("village_or_city", "locality", "area"):
                # Vishnu Puri and Vishnupuri are common spacing variants.
                a, b = a.replace(" ", ""), b.replace(" ", "")
            if a != b:
                return False
            if key not in ("district", "taluka"):
                specific = True
    return specific


def compatible_issue(a, b):
    # Only use explicitly named streets as a veto. Generic "on the road" is not a name.
    def streets(text):
        words = normalize(text).split()
        suffixes = {"street", "road", "lane", "avenue", "boulevard", "मार्ग", "रोड", "रस्ता", "गली"}
        generic = {"the", "a", "on", "my", "our", "near", "in", "at", "this", "से", "की"}
        return {words[i-1] for i, word in enumerate(words)
                if i and word in suffixes and words[i-1] not in generic}

    left, right = streets(a), streets(b)
    if left and right and left.isdisjoint(right):
        # Different scripts may be transliterations. Let multilingual embeddings decide.
        if any(x.isascii() == y.isascii() for x in left for y in right):
            return False

    def kinds(text):
        return {i for i, pattern in enumerate((
            r"leak|burst|गळती|गळत|रिसाव|लीकेज|फुटल|फट गई",
            r"contamin|dirty water|pollut|impure|दूषित|गंदा|गढूळ|घाणेरडे",
            r"no water|no supply|पाणी नाही|पानी नहीं",
            r"potholes?|pot holes?|खड्ड|गड्ढ",
            r"street ?lights?|पथदिव|स्ट्रीट लाइट",
            r"speed ?breakers?|गतिरोधक",
        )) if re.search(pattern, text.casefold())}
    x, y = kinds(a), kinds(b)
    return not x or not y or x == y


def reference(owner, anchor, cluster, version, department, category, supplied=None):
    stamp = supplied[:10] if supplied else str(int(time.time()))
    if not stamp.isascii() or not stamp.isdigit() or not 0 <= time.time() - int(stamp) <= 1800:
        return ""
    data = json.dumps(["nearby", stamp, owner, anchor, cluster, version, department, category]).encode()
    digest = hmac.new(_get_signing_key(), data, hashlib.sha256).digest()
    return stamp + base64.urlsafe_b64encode(digest).decode()
