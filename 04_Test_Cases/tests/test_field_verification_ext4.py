import asyncio
import random
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image, ImageDraw

from app.field_verification import adapter
from app.field_verification.adapter import Evidence, compare, require_field_verifier


def scene(seed):
    rng = random.Random(seed)
    image = Image.new("RGB", (160, 128), "white")
    draw = ImageDraw.Draw(image)
    for _ in range(70):
        x, y = rng.randrange(160), rng.randrange(128)
        draw.rectangle((x, y, x + rng.randrange(4, 26), y + rng.randrange(4, 26)),
                       fill=tuple(rng.randrange(256) for _ in range(3)))
    return image


def evidence(image, exif=None, **metadata):
    stream = BytesIO()
    image.save(stream, "PNG", **({"exif": exif} if exif else {}))
    return Evidence(stream.getvalue(), "image/png", **metadata)


def review(first, second, **overrides):
    policy = dict(evidence_mode="demo", sensitive=False, identity_hiding=False)
    result = compare(first, second, **(policy | overrides))
    assert set(result) == {"matched_signals", "differences", "uncertainty_flags", "outcome"}
    assert result["outcome"] in ("needs_review", "request_more_evidence")
    assert not any(word in str(result).lower() for word in ("fraud", "certified", "repaired", "verified"))
    return result


def test_exact_bytes_and_missing_metadata():
    item = evidence(scene(1))
    result = review(item, item)
    assert result["matched_signals"] == ["exact_sha256_reuse"]
    assert set(result["uncertainty_flags"]) == {"missing_or_invalid_capture_timestamp", "location_unavailable"}
    assert result["outcome"] == "needs_review"


@pytest.mark.parametrize("crop", [False, True])
def test_visual_copy_after_resize(crop):
    original = scene(2)
    copy = original.crop((26, 17, 138, 100)) if crop else original
    result = review(evidence(original), evidence(copy.resize((96, 80) if crop else (80, 64))))
    assert result["matched_signals"] == ["possible_cropped_or_resized_copy"]


def test_exif_and_supplied_location_and_time():
    exif = Image.Exif()
    exif[36867] = "2026:01:01 08:00:00"
    exif[34853] = {1: "N", 2: (19, 0, 0), 3: "E", 4: (77, 0, 0)}
    a = evidence(scene(3), exif)
    b = evidence(scene(4), location=(19, 78), captured_at="2026-01-02T08:00:00Z")
    result = review(a, b)
    assert result["differences"] == ["reported_locations_over_100m_apart"]
    assert result["uncertainty_flags"] == ["visual_relationship_uncertain"]
    assert result["outcome"] == "needs_review"


def test_unrelated_and_low_information_images():
    for a, b in [(scene(1), scene(8)), (Image.new("L", (40, 40)), Image.new("L", (80, 80)))]:
        result = review(evidence(a), evidence(b))
        assert not result["matched_signals"]
        assert result["outcome"] == "request_more_evidence"


@pytest.mark.parametrize("content", [b"", b"not an image", "example.png"])
def test_invalid_input(content):
    item = Evidence(content, "image/png")
    assert review(item, item)["uncertainty_flags"] == ["image_unavailable"]


@pytest.mark.parametrize("policy", [{"identity_hiding": True}, {"sensitive": True}, {"evidence_mode": "live"}])
def test_redaction_precedes_all_processing(monkeypatch, policy):
    monkeypatch.setattr(adapter, "_read", lambda _: pytest.fail("Restricted bytes were accessed"))
    assert review(None, None, **policy) == dict(matched_signals=[], differences=[],
                                                uncertainty_flags=["comparison_withheld"], outcome="needs_review")


@pytest.mark.parametrize("role", ["admin", "officer", "citizen", "department_user"])
def test_authorization(role):
    user = SimpleNamespace(role=role)
    if role in ("admin", "officer"):
        assert asyncio.run(require_field_verifier(user)) is user
    else:
        with pytest.raises(HTTPException) as denied:
            asyncio.run(require_field_verifier(user))
        assert denied.value.status_code == 403
