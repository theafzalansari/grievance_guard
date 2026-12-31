"""Small encoded images with distinct patterns and fresh JPEG camera metadata."""

from datetime import datetime, timezone
from io import BytesIO

from PIL import Image


def image_bytes(fmt: str, pattern: int = 0) -> bytes:
    image = Image.new("RGB", (16, 16), "navy")
    image.paste("orange", (pattern * 4, 0, pattern * 4 + 4, 10))
    output = BytesIO()
    if fmt == "JPEG":
        # Intake routes unverified complaints to human review before AI checks.
        exif = Image.Exif()
        exif[271] = "Test Camera Maker"
        exif[272] = "Test Camera Model"
        exif[0x8769] = {
            36867: datetime.now(timezone.utc).strftime("%Y:%m:%d %H:%M:%S"),
            36881: "+00:00",
            34855: 100,
        }
        image.save(output, format=fmt, exif=exif)
    else:
        image.save(output, format=fmt)
    return output.getvalue()
