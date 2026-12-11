"""Database client, lifecycle manager, and repositories."""

from app.database.client import (
    DatabaseManager,
    DatabaseUnavailableError,
    db_manager,
    get_database,
)
from app.database.dataset_repository import BulkUpsertResult, DatasetRepository
from app.database.department_repository import DepartmentRepository
from app.database.grievance_repository import GrievanceRepository

__all__ = [
    "BulkUpsertResult",
    "DatabaseManager",
    "DatabaseUnavailableError",
    "DatasetRepository",
    "DepartmentRepository",
    "GrievanceRepository",
    "db_manager",
    "get_database",
]
