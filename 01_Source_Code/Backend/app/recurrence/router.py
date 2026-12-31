"""Explicit opt-in registration in app.api.router."""

from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.auth_deps import require_roles
from app.database.client import get_database
from app.schemas.auth import UserPublicResponse

from .schemas import Review
from .service import review

router = APIRouter(prefix="/recurrence", tags=["recurrence"])


@router.get("/hotspots", response_model=Review)
async def hotspots(
    response: Response,
    from_date: date,
    through_date: date,
    taluka: str = Query(min_length=1, max_length=120, pattern=r"^\S+(?: \S+)*$"),
    district: str = Query(default="Nanded", min_length=1, max_length=120, pattern=r"^\S+(?: \S+)*$"),
    user: UserPublicResponse = Depends(require_roles("officer", "department_user", "admin")),
    database: Any = Depends(get_database),
) -> Review:
    """Inspect a single district/taluka over up to 1,096 inclusive UTC days."""
    if not 0 <= (through_date - from_date).days <= 1095 or through_date > datetime.now(timezone.utc).date():
        raise HTTPException(422, "Use a valid historical window of at most 1,096 days.")
    response.headers["Cache-Control"] = "private, no-store"
    try:
        return await review(database, user, district, taluka, from_date, through_date)
    except PermissionError as exc:
        raise HTTPException(403, "Staff scope required.") from exc
    except OverflowError as exc:
        raise HTTPException(503, "Analysis capacity exceeded. Check policy or narrow the window.") from exc
