"""Exercise preclassification and catalog routing without using a live AI key."""

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.agents.relevance_validator import validate_relevance
from app.ai.gemini_client import GeminiClient
from app.main import app
from app.services.dataset_loader import (
    CATEGORY_MASTER_COLUMNS, DEPARTMENT_DIRECTORY_COLUMNS, GRIEVANCE_HISTORY_COLUMNS,
    load_csv_dataset,
)
from app.services.dataset_validator import validate_datasets
from test_ai_intake import RichInMemoryDatabase, _mock_gemini_json, _wire_mocked_service


@pytest.fixture(scope="module")
def catalog():
    root = Path(__file__).resolve().parents[2] / "01_Source_Code" / "Database"
    return validate_datasets(
        categories_raw=load_csv_dataset(root / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS),
        departments_raw=load_csv_dataset(root / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS),
        history_raw=load_csv_dataset(root / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS),
    )


@pytest.fixture
def intake(catalog, monkeypatch):
    db = RichInMemoryDatabase()
    db["grievance_categories"]._docs = catalog.categories
    db["department_directory"]._docs = catalog.departments
    client = GeminiClient(api_key=None, model="test")
    sdk = MagicMock()
    generate = sdk.aio.models.generate_content = AsyncMock()
    monkeypatch.setattr(client, "_get_client", lambda: sdk)
    monkeypatch.setattr(app, "dependency_overrides", {})
    return _wire_mocked_service(client, db), generate


@pytest.mark.parametrize("text,tab,detected,category,department,title", [
    ("majhya area madhe light nahi aahe", "English", "Marathi", "C009", "D005", "Power outage in the area"),
    ("majhya area madhe light nahi aahe", "Marathi", "Marathi", "C009", "D005", "परिसरात वीज नाही"),
    ("hamare area me 3 din se pani nahi aa raha", "English", "Hindi", "C004", "D002", "No water for three days"),
    ("rastyavar khup kachra padla aahe", "English", "Marathi", "C007", "D003", "Garbage on the road"),
])
def test_romanized_intake(intake, text, tab, detected, category, department, title):
    client, generate = intake
    # The model suggests a category only. The real router must resolve the department.
    generate.return_value = MagicMock(text=_mock_gemini_json(
        original_text=text, detected_language=detected, suggested_title=title,
        issue_description=title, complaint_summary=title, suggested_category_id=category,
        suggested_department_id=None, suggested_department_name=None, suggested_category_name=None,
        suggested_subcategory=None, relevant_entities=[], explanation="Matched the reported service.",
    ))
    response = client.post("/api/v1/ai/intake/analyze", json={"text": text, "language": tab})
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["relevance_status"] == "relevant"
    assert data["original_text"] == text and data["detected_language"] == detected
    assert data["extracted_fields"]["department_id"] == department
    assert data["extracted_fields"]["title"] == title
    generate.assert_awaited_once()
    request = generate.await_args.kwargs
    assert f"Citizen-selected language hint: {tab}" in request["contents"]
    assert text in request["contents"]
    instruction = request["config"].system_instruction
    assert "Romanized Marathi" in instruction and "Hinglish" in instruction
    assert "regardless of the selected UI language" in instruction


@pytest.mark.parametrize("text", [
    "write a python program to sort an array", "hello", "what is 2+2",
    "tell me a joke about water", "order a pizza", "buy some lights", "order pani puri",
    "I love the current fashion", "Divya is my friend", "the highlight was amazing",
    "the final score was close", "माझे नाव जलद आहे",
])
def test_non_civic_messages_stop_before_gemini(intake, text):
    assert validate_relevance(text).status == "irrelevant"
    client, generate = intake
    assert client.post("/api/v1/ai/intake/analyze", json={"text": text}).status_code == 422
    generate.assert_not_awaited()


@pytest.mark.parametrize("text", [
    "LIGHT NAHI AAHE!", "bijli band hai", "vij naahi", "ganda paani aa raha hai",
    "light geli aahe", "ganda pani", "The lights aren't working",
    "sadak par gaddhe hain", "naali choke hai", "shala madhe machhar aahet",
    "हमारे यहाँ बिजली नहीं है।", "रस्त्यावर खूप कचरा पडला आहे।", "पाणीपुरवठा बंद आहे",
    "The lights are not working", "मेरे इलाके में नाली बंद है",
])
def test_civic_vocabulary(text):
    assert validate_relevance(text).status == "relevant"
