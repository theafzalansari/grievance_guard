"""Database connection lifecycle and failure-handling tests."""

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

from app.database.client import DatabaseManager, DatabaseUnavailableError  # noqa: E402


def test_database_skips_placeholder_uri() -> None:
    """Connecting with a placeholder URI should fail gracefully without raising."""
    manager = DatabaseManager()
    connected = asyncio.run(
        manager.connect(
            "mongodb+srv://<username>:<password>@<cluster>.mongodb.net/",
            "grievance_guard",
        )
    )
    assert connected is False
    assert manager.is_connected is False
    assert manager.last_error == "MONGODB_URI is not configured."


def test_database_connect_verify_and_close() -> None:
    """Connecting with a valid mocked AsyncMongoClient should ping, create indexes, and close."""
    mock_collection = MagicMock()
    mock_collection.create_index = AsyncMock(return_value="idx_ok")

    mock_db = MagicMock()
    mock_db.__getitem__.return_value = mock_collection

    mock_admin = MagicMock()
    mock_admin.command = AsyncMock(return_value={"ok": 1})

    mock_client = MagicMock()
    mock_client.admin = mock_admin
    mock_client.__getitem__.return_value = mock_db
    mock_client.close = AsyncMock(return_value=None)

    manager = DatabaseManager()
    with patch("app.database.client.AsyncMongoClient", return_value=mock_client):
        connected = asyncio.run(manager.connect("mongodb://localhost:27017", "grievance_guard"))

    assert connected is True
    assert manager.is_connected is True
    assert manager.database_name == "grievance_guard"
    assert mock_admin.command.await_count == 1
    from app.database.client import EVIDENCE_SHA256_FIELDS

    assert mock_collection.create_index.await_count == 58 + len(EVIDENCE_SHA256_FIELDS)
    for field in EVIDENCE_SHA256_FIELDS:
        mock_collection.create_index.assert_any_await([(field, 1)], sparse=True)
    mock_collection.create_index.assert_any_await([("round_id", 1)])
    mock_collection.create_index.assert_any_await([("department_id", 1), ("created_at", -1)])
    mock_collection.create_index.assert_any_await([("grievance_ids", 1)])
    mock_collection.create_index.assert_any_await([("followed_cluster_id", 1)], sparse=True)
    mock_collection.create_index.assert_any_await(
        [("created_at", -1)], name="gis_confirmed_sites",
        partialFilterExpression={"issue_pin.latitude": {"$exists": True}},
    )
    mock_collection.create_index.assert_any_await(
        [("category_id", 1), ("department_id", 1), ("submission_date", -1)]
    )
    mock_collection.create_index.assert_any_await([("category_id", 1), ("submission_date", -1)])

    asyncio.run(manager.close())
    assert manager.is_connected is False
    assert mock_client.close.await_count == 1


def test_database_handles_ping_failure_gracefully() -> None:
    """If MongoDB ping raises an exception, manager stays disconnected and raises on access."""
    mock_admin = MagicMock()
    mock_admin.command = AsyncMock(side_effect=RuntimeError("Server selection timed out"))

    mock_client = MagicMock()
    mock_client.admin = mock_admin
    mock_client.close = AsyncMock(return_value=None)

    manager = DatabaseManager()
    with patch("app.database.client.AsyncMongoClient", return_value=mock_client):
        connected = asyncio.run(manager.connect("mongodb://localhost:27017", "grievance_guard"))

    assert connected is False
    assert manager.is_connected is False
    assert "Server selection timed out" in (manager.last_error or "")

    try:
        _ = manager.database
        raise AssertionError("Expected DatabaseUnavailableError")
    except DatabaseUnavailableError:
        pass
