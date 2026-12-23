"""Verified static district-aware taluka-centroid lookup for Maharashtra talukas.

IMPORTANT: These are approximate taluka-level administrative centroids,
never exact citizen complaint coordinates.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

APPROXIMATE_LOCATION_LABEL = "Approximate hotspot location — taluka-level data"


@dataclass(frozen=True)
class TalukaCentroid:
    taluka: str
    district: str
    latitude: float
    longitude: float


# Approximate administrative centroids for verified Maharashtra talukas
# across Nanded, Pune, and Nashik districts.
_SUPPORTED_CENTROIDS: tuple[TalukaCentroid, ...] = (
    # Nanded District (16 talukas)
    TalukaCentroid("Ardhapur", "Nanded", 19.2869, 77.3728),
    TalukaCentroid("Bhokar", "Nanded", 19.2185, 77.6694),
    TalukaCentroid("Biloli", "Nanded", 18.7749, 77.7285),
    TalukaCentroid("Degloor", "Nanded", 18.5494, 77.5754),
    TalukaCentroid("Dharmabad", "Nanded", 18.8986, 77.8489),
    TalukaCentroid("Hadgaon", "Nanded", 19.4938, 77.6644),
    TalukaCentroid("Himayatnagar", "Nanded", 19.4316, 77.8686),
    TalukaCentroid("Kandhar", "Nanded", 18.8828, 77.1972),
    TalukaCentroid("Kinwat", "Nanded", 19.6197, 78.2022),
    TalukaCentroid("Loha", "Nanded", 18.9531, 77.1078),
    TalukaCentroid("Mahur", "Nanded", 19.8328, 77.9153),
    TalukaCentroid("Mudkhed", "Nanded", 19.1672, 77.5144),
    TalukaCentroid("Mukhed", "Nanded", 18.7031, 77.3672),
    TalukaCentroid("Naigaon", "Nanded", 18.8706, 77.4981),
    TalukaCentroid("Nanded", "Nanded", 19.1383, 77.3210),
    TalukaCentroid("Umri", "Nanded", 19.0489, 77.6589),
    # Pune District
    TalukaCentroid("Haveli", "Pune", 18.5204, 73.8567),
    TalukaCentroid("Mulshi", "Pune", 18.5008, 73.5139),
    TalukaCentroid("Maval", "Pune", 18.7376, 73.6352),
    TalukaCentroid("Baramati", "Pune", 18.1506, 74.5768),
    TalukaCentroid("Shirur", "Pune", 18.8266, 74.3746),
    TalukaCentroid("Khed", "Pune", 18.8548, 73.8842),
    # Nashik District
    TalukaCentroid("Nashik", "Nashik", 19.9975, 73.7898),
    TalukaCentroid("Igatpuri", "Nashik", 19.6956, 73.5625),
    TalukaCentroid("Sinnar", "Nashik", 19.8451, 73.9985),
    TalukaCentroid("Niphad", "Nashik", 20.0772, 74.1072),
    TalukaCentroid("Dindori", "Nashik", 20.2039, 73.8359),
    TalukaCentroid("Trimbakeshwar", "Nashik", 19.9322, 73.5306),
)

_CENTROIDS_BY_DISTRICT_TALUKA: dict[tuple[str, str], TalukaCentroid] = {
    (c.district.lower(), c.taluka.lower()): c for c in _SUPPORTED_CENTROIDS
}

# Taluka-only fallback when district is omitted, for unambiguous talukas.
_TALUKA_CENTROIDS: dict[str, TalukaCentroid] = {
    c.taluka.lower(): c for c in _SUPPORTED_CENTROIDS
}

_DISTRICT_ALIASES: dict[str, str] = {
    "pune district": "pune",
    "nashik district": "nashik",
    "nanded district": "nanded",
}

_ALIASES: dict[str, str] = {
    "nanded city": "nanded",
    "nanded waghala": "nanded",
    "naigaon kh": "naigaon",
    "naigaon khairgaon": "naigaon",
    "deglur": "degloor",
    "pune city": "haveli",
    "vadgaon maval": "maval",
    "rajgurunagar": "khed",
    "nashik city": "nashik",
}


def _normalize_token(value: str | None) -> str:
    if not value:
        return ""
    cleaned = re.sub(r"[^a-z\s]", " ", value.strip().lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_district_name(district: str | None) -> str:
    """Normalize district name for deterministic centroid lookup."""
    cleaned = _normalize_token(district)
    if cleaned in _DISTRICT_ALIASES:
        return _DISTRICT_ALIASES[cleaned]
    return cleaned


def normalize_taluka_name(taluka: str | None) -> str:
    """Normalize taluka name for deterministic centroid lookup."""
    cleaned = _normalize_token(taluka)
    if cleaned in _ALIASES:
        return _ALIASES[cleaned]
    return cleaned


def lookup_taluka_centroid(
    taluka: str | None,
    district: str | None = None,
) -> TalukaCentroid | None:
    """Return approximate centroid for a supported (district, taluka), or None if unmatched."""
    taluka_key = normalize_taluka_name(taluka)
    if not taluka_key:
        return None
    district_key = normalize_district_name(district)
    if district_key:
        return _CENTROIDS_BY_DISTRICT_TALUKA.get((district_key, taluka_key))
    return _TALUKA_CENTROIDS.get(taluka_key)


def list_supported_talukas() -> list[TalukaCentroid]:
    """Return all supported taluka centroids."""
    return list(_SUPPORTED_CENTROIDS)
