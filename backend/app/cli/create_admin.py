"""Create a new local administrator or reset an existing administrator's password."""

from __future__ import annotations

import argparse
import asyncio
import getpass
import secrets
from datetime import datetime, timezone

from app.core.config import get_settings
from app.core.security import hash_password
from app.database.audit_repository import AuditRepository
from app.database.auth_repository import AuthRepository
from app.database.client import db_manager
from app.schemas.auth import normalize_email
from app.services.audit_service import AuditService


async def _run(email: str, password: str, full_name: str) -> None:
    settings = get_settings()
    connected = await db_manager.connect(
        uri=settings.mongodb_uri,
        database_name=settings.mongodb_database,
    )
    if not connected:
        raise SystemExit("Unable to connect to MongoDB. Check MONGODB_URI.")

    try:
        database = db_manager.database
        auth_repo = AuthRepository(database)
        audit = AuditService(AuditRepository(database))
        email_norm = normalize_email(email)
        now = datetime.now(timezone.utc)
        existing = await auth_repo.get_user_by_email(email_norm)

        if existing is not None:
            if existing.get("role") != "admin":
                raise SystemExit(
                    "That email belongs to a non-admin account; refusing to elevate it from the CLI."
                )
            await auth_repo.update_user(
                existing["user_id"],
                {
                    "full_name": full_name.strip() or existing.get("full_name") or "System Administrator",
                    "password_hash": hash_password(password),
                    "is_active": True,
                    "updated_at": now,
                },
            )
            await auth_repo.revoke_all_user_sessions(existing["user_id"])
            await audit.record_event(
                event_type="ADMIN_PASSWORD_RESET",
                actor_type="system",
                entity_type="user",
                entity_id=existing["user_id"],
                metadata={"via": "local_cli"},
            )
            print(f"Updated admin password and revoked existing sessions: {email_norm}")
            return

        user_id = f"USR-{secrets.token_hex(6).upper()}"
        await auth_repo.create_user(
            {
                "user_id": user_id,
                "full_name": full_name.strip() or "System Administrator",
                "email": email_norm,
                "email_normalized": email_norm,
                "password_hash": hash_password(password),
                "phone": None,
                "role": "admin",
                "department_id": None,
                "department_name": None,
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            }
        )
        await audit.record_event(
            event_type="ADMIN_ACCOUNT_CREATED",
            actor_type="system",
            entity_type="user",
            entity_id=user_id,
            metadata={"via": "local_cli"},
        )
        print(f"Created administrator: {email_norm} ({user_id})")
    finally:
        await db_manager.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create a local GrievanceGuard admin account or reset an existing admin password."
    )
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument("--name", default="System Administrator", help="Admin display name")
    args = parser.parse_args()

    password = getpass.getpass("New admin password (min 8 chars): ")
    confirm = getpass.getpass("Confirm admin password: ")
    if len(password) < 8:
        raise SystemExit("Admin password must be at least 8 characters.")
    if password != confirm:
        raise SystemExit("Passwords did not match.")

    asyncio.run(_run(email=args.email, password=password, full_name=args.name))


if __name__ == "__main__":
    main()
