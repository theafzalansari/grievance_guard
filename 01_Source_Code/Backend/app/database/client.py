"""Asynchronous MongoDB client lifecycle and index management."""

import logging
from typing import Any

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient

logger = logging.getLogger(__name__)


# Every branch of the exact-match evidence lookup needs its own multikey index.
EVIDENCE_SHA256_FIELDS = (
    "complaint_evidence.sha256", "complaint_evidence.integrity_report.sha256",
    "resolution_evidence.sha256", "resolution_evidence.integrity_report.sha256",
    "attachments.integrity_report.sha256", "resolution_attachments.integrity_report.sha256",
)


class DatabaseUnavailableError(RuntimeError):
    """Raised when a database operation is requested while MongoDB is disconnected."""


class DatabaseManager:
    """Manages the AsyncMongoClient lifecycle and database readiness state."""

    def __init__(self) -> None:
        self._client: AsyncMongoClient[dict[str, Any]] | None = None
        self._database: Any | None = None
        self._database_name: str = "grievance_guard"
        self._uri: str | None = None
        self._connected: bool = False
        self._last_error: str | None = None

    @property
    def is_connected(self) -> bool:
        """Return True only when MongoDB connection and ping verification succeeded."""
        return self._connected and self._database is not None

    @property
    def database_name(self) -> str:
        """Return the configured MongoDB database name."""
        return self._database_name

    @property
    def last_error(self) -> str | None:
        """Return the last connection error message, if any."""
        return self._last_error

    @property
    def database(self) -> Any:
        """Return active database handle or raise DatabaseUnavailableError."""
        if not self.is_connected or self._database is None:
            raise DatabaseUnavailableError(
                self._last_error or "MongoDB connection is not initialized."
            )
        return self._database

    @staticmethod
    def _is_placeholder_uri(uri: str | None) -> bool:
        if not uri or not uri.strip():
            return True
        return "<username>" in uri or "<password>" in uri or "<cluster>" in uri

    async def connect(self, uri: str | None, database_name: str) -> bool:
        """Initialize AsyncMongoClient, verify connectivity via ping, and ensure indexes."""
        self._database_name = database_name
        self._uri = uri
        self._connected = False
        self._last_error = None

        if self._is_placeholder_uri(uri):
            self._last_error = "MONGODB_URI is not configured."
            logger.info("MongoDB startup skipped: %s", self._last_error)
            return False

        try:
            # Atlas SRV resolution can be slow on networks with multiple or stale
            # DNS servers. 15s gives dnspython enough time to fall through them.
            client: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(
                uri,
                serverSelectionTimeoutMS=15000,
                connectTimeoutMS=15000,
                appname="GrievanceGuard",
            )
            await client.admin.command("ping")
            database = client[database_name]
            self._client = client
            self._database = database
            self._connected = True
            await self.ensure_indexes()
            logger.info("Connected to MongoDB database '%s'.", database_name)
            return True
        except Exception as exc:  # pragma: no cover - defensive boundary
            self._last_error = str(exc)
            self._connected = False
            self._database = None
            if self._client is not None:
                await self._client.close()
                self._client = None
            logger.warning("MongoDB connection failed: %s", type(exc).__name__)
            return False

    async def ensure_indexes(self) -> None:
        """Create required indexes on operational and dataset collections."""
        if self._database is None:
            return

        # Operational collections
        grievances = self._database["grievances"]
        await grievances.create_index([("grievance_id", ASCENDING)], unique=True)
        await grievances.create_index([("status", ASCENDING)])
        for field in EVIDENCE_SHA256_FIELDS:
            await grievances.create_index([(field, ASCENDING)], sparse=True)
        await grievances.create_index([("category", ASCENDING)])
        await grievances.create_index([("category_id", ASCENDING)])
        await grievances.create_index([("category_id", ASCENDING), ("submission_date", DESCENDING)])
        await grievances.create_index([("created_at", DESCENDING)])
        await grievances.create_index([("submission_date", DESCENDING)])
        await grievances.create_index([("assigned_department", ASCENDING)])
        await grievances.create_index([("department_id", ASCENDING)])
        await grievances.create_index([("priority", ASCENDING)])
        await grievances.create_index([("submitted_by_user_id", ASCENDING)])
        await grievances.create_index([("assigned_staff_user_id", ASCENDING)])

        notifications = self._database["notifications"]
        await notifications.create_index([("notification_id", ASCENDING)], unique=True)
        await notifications.create_index([("idempotency_key", ASCENDING)], unique=True)
        await notifications.create_index([("recipient_user_id", ASCENDING), ("created_at", DESCENDING)])
        await notifications.create_index(
            [("recipient_user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)]
        )
        await notifications.create_index([("grievance_id", ASCENDING), ("created_at", DESCENDING)])

        departments = self._database["departments"]
        await departments.create_index([("code", ASCENDING)], unique=True)
        await departments.create_index([("name", ASCENDING)])

        # Phase 1 synthetic dataset collections
        grievance_categories = self._database["grievance_categories"]
        await grievance_categories.create_index([("category_id", ASCENDING)], unique=True)

        department_directory = self._database["department_directory"]
        await department_directory.create_index([("department_id", ASCENDING)], unique=True)

        grievance_history = self._database["grievance_history"]
        await grievance_history.create_index([("grievance_id", ASCENDING)], unique=True)
        await grievance_history.create_index([("category_id", ASCENDING)])
        await grievance_history.create_index([("department_id", ASCENDING)])
        await grievance_history.create_index([("submission_date", DESCENDING)])
        await grievance_history.create_index([("status", ASCENDING)])

        # Phase 8 operational collections
        sla_escalations = self._database["sla_escalations"]
        await sla_escalations.create_index(
            [("grievance_id", ASCENDING), ("escalation_level", ASCENDING)],
            unique=True,
        )
        await sla_escalations.create_index([("created_at", DESCENDING)])
        await sla_escalations.create_index([("sla_status", ASCENDING)])

        incident_clusters = self._database["incident_clusters"]
        await self._database["community_observations"].create_index([("round_id", ASCENDING)])
        await grievances.create_index([("department_id", ASCENDING), ("created_at", DESCENDING)])
        await incident_clusters.create_index([("cluster_id", ASCENDING)], unique=True)
        await incident_clusters.create_index([("grievance_ids", ASCENDING)])
        await grievances.create_index([("followed_cluster_id", ASCENDING)], sparse=True)
        await grievances.create_index([("created_at", DESCENDING)], name="gis_confirmed_sites",
                                      partialFilterExpression={"issue_pin.latitude": {"$exists": True}})
        await grievances.create_index([("category_id", ASCENDING), ("department_id", ASCENDING),
                                       ("submission_date", DESCENDING)])
        await incident_clusters.create_index([("status", ASCENDING)])
        await incident_clusters.create_index([("category_id", ASCENDING)])
        await incident_clusters.create_index([("updated_at", DESCENDING)])

        audit_logs = self._database["audit_logs"]
        await audit_logs.create_index([("event_id", ASCENDING)], unique=True)
        await audit_logs.create_index([("event_type", ASCENDING)])
        await audit_logs.create_index([("actor_type", ASCENDING)])
        await audit_logs.create_index([("entity_type", ASCENDING)])
        await audit_logs.create_index([("entity_id", ASCENDING)])
        await audit_logs.create_index([("timestamp", DESCENDING)])

        # Phase 10 authentication & RBAC collections
        users = self._database["users"]
        await users.create_index([("user_id", ASCENDING)], unique=True)
        await users.create_index([("email_normalized", ASCENDING)], unique=True)
        await users.create_index([("role", ASCENDING)])
        await users.create_index([("department_id", ASCENDING)])
        await users.create_index([("is_active", ASCENDING)])

        auth_sessions = self._database["auth_sessions"]
        await auth_sessions.create_index([("session_id", ASCENDING)], unique=True)
        await auth_sessions.create_index([("refresh_token_hash", ASCENDING)], unique=True)
        await auth_sessions.create_index([("user_id", ASCENDING)])
        await auth_sessions.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

        # Phase 11 password recovery tokens
        password_reset_tokens = self._database["password_reset_tokens"]
        await password_reset_tokens.create_index([("token_id", ASCENDING)], unique=True)
        await password_reset_tokens.create_index([("token_hash", ASCENDING)], unique=True)
        await password_reset_tokens.create_index([("user_id", ASCENDING)])
        await password_reset_tokens.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

    async def verify_connection(self) -> bool:
        """Actively ping MongoDB, reconnecting if startup was unsuccessful."""
        if self._client is None:
            # Startup may have failed because of a transient DNS/network issue.
            # Retry on readiness checks so the demo can recover without a restart.
            return await self.connect(self._uri, self._database_name)

        try:
            await self._client.admin.command("ping")
            self._connected = True
            self._last_error = None
            return True
        except Exception as exc:
            self._connected = False
            self._last_error = str(exc)
            if self._client is not None:
                await self._client.close()
                self._client = None
                self._database = None
            return False

    async def ensure_connected(self) -> Any:
        """Return active database handle, attempting lazy reconnect if startup failed."""
        if not self.is_connected or self._database is None:
            if self._uri and not self._is_placeholder_uri(self._uri):
                await self.connect(self._uri, self._database_name)
        return self.database

    async def close(self) -> None:
        """Close the AsyncMongoClient cleanly during application shutdown."""
        if self._client is not None:
            await self._client.close()
        self._client = None
        self._database = None
        self._connected = False


db_manager = DatabaseManager()


async def get_database() -> Any:
    """FastAPI dependency returning the active MongoDB database handle."""
    return await db_manager.ensure_connected()
