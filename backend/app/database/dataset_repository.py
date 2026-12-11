"""MongoDB repository for idempotent Phase 1 dataset synchronization."""

from dataclasses import dataclass
from typing import Any

from pymongo import UpdateOne


@dataclass(frozen=True)
class BulkUpsertResult:
    """Actual MongoDB bulk upsert operation counts."""

    inserted_records: int
    updated_records: int


class DatasetRepository:
    """Data-access layer restricted to the three dedicated dataset collections."""

    ALLOWED_COLLECTIONS = frozenset(
        {"grievance_categories", "department_directory", "grievance_history"}
    )

    def __init__(self, database: Any) -> None:
        self._database = database

    async def upsert_documents(
        self,
        collection_name: str,
        key_field: str,
        documents: list[dict[str, Any]],
    ) -> BulkUpsertResult:
        """Idempotently upsert documents by their stable primary key field."""
        if collection_name not in self.ALLOWED_COLLECTIONS:
            raise ValueError(f"Collection '{collection_name}' is not a dataset collection.")

        if not documents:
            return BulkUpsertResult(inserted_records=0, updated_records=0)

        collection = self._database[collection_name]
        operations = [
            UpdateOne(
                {key_field: doc[key_field]},
                {"$set": doc},
                upsert=True,
            )
            for doc in documents
        ]

        result = await collection.bulk_write(operations, ordered=False)
        return BulkUpsertResult(
            inserted_records=int(result.upserted_count),
            updated_records=int(result.modified_count),
        )
