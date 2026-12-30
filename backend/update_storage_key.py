"""Run from an interactive Ubuntu terminal. Never pass credentials as arguments."""
import getpass
import logging
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings

import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"


def replace_key(raw, key):
    pattern = rb"(?m)^(SUPABASE_SECRET_KEY=)[^\s#]+(?=\r?$)"
    if len(re.findall(rb"(?im)^[ \t]*(?:export[ \t]+)?SUPABASE_SECRET_KEY[ \t]*=", raw)) != 1:
        raise SystemExit("Expected exactly one key assignment. No changes.")
    updated, count = re.subn(pattern, lambda m: m[1] + key.encode("ascii"), raw)
    if count != 1:
        raise SystemExit("Unexpected key line format. No changes.")
    return updated


def main():
    logging.disable(logging.CRITICAL)
    warnings.simplefilter("error", getpass.GetPassWarning)
    if not sys.stdin.isatty() or ENV.is_symlink():
        raise SystemExit("Use an interactive terminal and a regular root .env file.")
    raw = ENV.read_bytes()
    cfg = dotenv_values(ENV, interpolate=False)
    url = (cfg.get("SUPABASE_URL") or "").rstrip("/")
    bucket = cfg.get("SUPABASE_STORAGE_BUCKET") or ""
    if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not re.fullmatch(r"[\w-]+", bucket):
        raise SystemExit("Check URL and bucket. No changes.")
    key = getpass.getpass("New Supabase secret key (hidden): ")
    if not re.fullmatch(r"sb_secret_[A-Za-z0-9_-]+", key):
        raise SystemExit("Expected a modern Supabase secret key. No changes.")
    updated = replace_key(raw, key)
    with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_bytes(updated)
        if ENV.read_bytes() != raw:
            raise SystemExit("File changed during entry. No changes. Retry.")
        os.replace(tmp, ENV)
    finally:
        tmp.unlink(missing_ok=True)
    if ENV.read_bytes() != updated:
        raise SystemExit("File changed after save. Check disk before retrying.")
    print("Root .env saved. Other lines unchanged.")
    from app.core.config import Settings
    from app.services.evidence_storage_service import EvidenceStorageService

    service = EvidenceStorageService(settings=Settings())
    if service._ensure_enabled() != (url, key, bucket):
        raise SystemExit("Backend configuration differs from root .env. Check overrides.")
    response = httpx.get(url + "/storage/v1/bucket/" + bucket,
                         headers=service._auth_headers(key), timeout=15, follow_redirects=False)
    print("Bucket GET HTTP", response.status_code)
    if response.status_code != 200:
        raise SystemExit("Bucket access unverified. Check project, key and bucket.")
    data = response.json()
    if data.get("id") != bucket or data.get("public") is not False:
        raise SystemExit("Expected private bucket not confirmed.")
    print("Private bucket verified.")


if __name__ == "__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as exc:
        sys.exit("Stopped: " + type(exc).__name__ + ". Check save status above.")
