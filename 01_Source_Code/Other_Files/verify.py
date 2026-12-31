"""Run the backend suite with the bundled policy lab and synthetic settings."""

import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import pytest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "01_Source_Code"
SAMPLES = ROOT / "04_Test_Cases" / "Sample_Test_Data"


def main() -> int:
    os.chdir(ROOT)
    sys.path.insert(0, str(SOURCE / "Backend"))
    from app.core.config import Settings

    # Do not load a developer's credentials or connect to their database.
    Settings.model_config["env_file"] = None
    for key in list(os.environ):
        if key.lower() in Settings.model_fields or key.upper() == "MONGODB_DB_NAME":
            del os.environ[key]
    with TemporaryDirectory() as temp:
        with ZipFile(SOURCE / "Database" / "HackFusion_Policy_Updates.zip") as lab:
            lab.extractall(temp, [name for name in lab.namelist() if name.endswith(".csv")])
        with ZipFile(SAMPLES / "policy_reference.zip") as reference:
            expected = reference.extract("results/expected.csv", temp)
        shutil.copyfile(SAMPLES / "scenarios.json", Path(temp) / "scenarios.json")
        os.environ.update(
            MONGODB_URI="mongodb://localhost:27017",
            MONGODB_DATABASE="grievance_guard_test",
            GEMINI_API_KEY="dummy-gemini-key",
            GROQ_API_KEY="dummy-groq-key",
            AUTH_SECRET_KEY="test-only-auth-secret-for-offline-suite",
            ANALYSIS_TOKEN_SECRET="test-only-analysis-secret-for-offline-suite",
            POLICY_DATASET_DIR=temp,
            NIGHT_EXPECTED=expected,
        )
        args = sys.argv[1:]
        if "--extensions" in args:
            args.remove("--extensions")
            manifest = SAMPLES.parent / "extensions.json"
            extensions = json.loads(manifest.read_text(encoding="utf-8"))
            for extension in extensions:
                print(extension["id"], extension["name"])
                for layer in ("frontend", "backend"):
                    if not Path(extension[layer]).is_file():
                        raise FileNotFoundError(extension[layer])
                args.extend(extension["tests"])
        return pytest.main(["-q", "--tb=short", *args])


if __name__ == "__main__":
    sys.exit(main())
