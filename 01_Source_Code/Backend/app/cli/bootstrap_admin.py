"""Safe CLI command to bootstrap the initial administrator account."""

from __future__ import annotations

import argparse
import asyncio
import getpass

from app.core.config import get_settings
from app.database.auth_repository import AuthRepository
from app.database.client import db_manager
from app.database.reference_repository import ReferenceRepository
from app.services.auth_service import AuthService


async def _run_bootstrap(email: str, password: str, full_name: str) -> None:
    settings = get_settings()
    connected = await db_manager.connect(
        uri=settings.mongodb_uri,
        database_name=settings.mongodb_database,
    )
    if not connected:
        raise SystemExit("Unable to connect to MongoDB. Check MONGODB_URI.")
    try:
        service = AuthService(
            auth_repository=AuthRepository(db_manager.database),
            reference_repository=ReferenceRepository(db_manager.database),
            settings=settings,
        )
        created = await service.bootstrap_initial_admin(
            email=email,
            password=password,
            full_name=full_name,
        )
        if created is None:
            print("Admin bootstrap skipped: an administrator account already exists.")
        else:
            print(f"Bootstrapped initial admin: {created.user_id} ({created.email})")
    finally:
        await db_manager.close()


def main() -> None:
    settings = get_settings()
    parser = argparse.ArgumentParser(description="Bootstrap initial GrievanceGuard admin user.")
    parser.add_argument("--email", default=settings.initial_admin_email, help="Admin email")
    parser.add_argument("--name", default=settings.initial_admin_name, help="Admin full name")
    args = parser.parse_args()

    email = args.email or input("Admin email: ").strip()
    password = settings.initial_admin_password or getpass.getpass("Admin password (min 8 chars): ")
    if len(password) < 8:
        raise SystemExit("Admin password must be at least 8 characters.")

    asyncio.run(_run_bootstrap(email=email, password=password, full_name=args.name))


if __name__ == "__main__":
    main()
