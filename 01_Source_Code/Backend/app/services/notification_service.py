"""Central event-driven notification service (in-app RBAC + single-template EmailJS)."""

from __future__ import annotations

import logging
import secrets
from datetime import datetime, timezone
from typing import Any

from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import Settings
from app.database.auth_repository import AuthRepository
from app.database.notification_repository import NotificationRepository
from app.schemas.auth import UserRole
from app.schemas.notification import (
    AdminNotificationListResponse,
    AdminNotificationMonitoringItem,
    NotificationEventType,
    NotificationListResponse,
    NotificationResponse,
)
from app.services.identity import protected
from app.services.emailjs_service import EmailJSConfigError, EmailJSDeliveryError, EmailJSService

logger = logging.getLogger(__name__)


def _to_notification_response(doc: dict[str, Any]) -> NotificationResponse:
    return NotificationResponse(
        notification_id=doc["notification_id"],
        recipient_user_id=doc["recipient_user_id"],
        recipient_role=doc["recipient_role"],
        grievance_id=doc["grievance_id"],
        event_type=doc["event_type"],
        title=doc["title"],
        message=doc["message"],
        created_at=doc["created_at"],
        read_at=doc.get("read_at"),
        is_read=bool(doc.get("is_read", False)),
        action_url=doc["action_url"],
        metadata=doc.get("metadata") or {},
        email_delivery_status=doc.get("email_delivery_status", "not_applicable"),
    )


def _to_admin_monitoring_item(doc: dict[str, Any]) -> AdminNotificationMonitoringItem:
    return AdminNotificationMonitoringItem(
        notification_id=doc["notification_id"],
        recipient_user_id="Protected" if doc["recipient_role"] == "citizen" else doc["recipient_user_id"],
        recipient_role=doc["recipient_role"],
        grievance_id=doc["grievance_id"],
        event_type=doc["event_type"],
        title=doc["title"],
        created_at=doc["created_at"],
        is_read=bool(doc.get("is_read", False)),
        email_delivery_status=doc.get("email_delivery_status", "not_applicable"),
        email_retry_count=int(doc.get("email_retry_count", 0)),
        email_last_attempted_at=doc.get("email_last_attempted_at"),
        email_delivered_at=doc.get("email_delivered_at"),
        email_last_error=None if doc["recipient_role"] == "citizen" else doc.get("email_last_error"),
        email_template_id_used=doc.get("email_template_id_used"),
    )


class NotificationService:
    """Coordinates role-scoped in-app notifications and single-template citizen emails."""

    def __init__(
        self,
        *,
        database: AsyncDatabase[dict[str, Any]],
        settings: Settings,
        emailjs_service: EmailJSService | None = None,
    ) -> None:
        self._database = database
        self._repo = NotificationRepository(database)
        self._auth_repo = AuthRepository(database)
        self._settings = settings
        self._emailjs = emailjs_service or EmailJSService(settings)

    def _build_tracking_url(self, grievance_id: str) -> str:
        base = self._settings.frontend_base_url.rstrip("/")
        return f"{base}/track-grievance?id={grievance_id}"

    def _action_url_for_role(self, role: UserRole, grievance_id: str) -> str:
        if role == "citizen":
            return f"/citizen/track?id={grievance_id}"
        if role == "department_user":
            return f"/department/grievances?id={grievance_id}"
        return f"/app/grievances?id={grievance_id}"

    async def notify_incident_progress(self, cluster_id, status, timestamp):
        rows = self._database["grievances"].find(
            {"followed_cluster_id": cluster_id, "status": {"$nin": ["closed", "resolved"]}},
            {"submitted_by_user_id": 1, "grievance_id": 1})
        async for row in rows:
            owner = row.get("submitted_by_user_id")
            if owner:
                await self._create_in_app_notification(
                    recipient_user_id=owner, recipient_role="citizen", grievance_id=row["grievance_id"],
                    event_type="INCIDENT_PROGRESS", title="Nearby incident update",
                    message=f"The incident you follow is now {status}. Your grievance remains independently tracked.",
                    idempotency_key=f"incident:{cluster_id}:{status}:{timestamp.isoformat()}:{owner}")

    async def _create_in_app_notification(
        self,
        *,
        recipient_user_id: str,
        recipient_role: UserRole,
        grievance_id: str,
        event_type: NotificationEventType,
        title: str,
        message: str,
        idempotency_key: str,
        metadata: dict[str, Any] | None = None,
        expect_email: bool = False,
    ) -> tuple[dict[str, Any] | None, bool]:
        now = datetime.now(timezone.utc)
        doc: dict[str, Any] = {
            "notification_id": f"NTF-{now.year}-{secrets.token_hex(5).upper()}",
            "idempotency_key": idempotency_key,
            "recipient_user_id": recipient_user_id,
            "recipient_role": recipient_role,
            "grievance_id": grievance_id,
            "event_type": event_type,
            "title": title,
            "message": message,
            "created_at": now,
            "read_at": None,
            "is_read": False,
            "action_url": self._action_url_for_role(recipient_role, grievance_id),
            "metadata": metadata or {},
            "email_delivery_status": "pending" if expect_email else "not_applicable",
            "email_retry_count": 0,
            "email_last_attempted_at": None,
            "email_last_error": None,
            "email_delivered_at": None,
            "email_template_id_used": None,
        }
        try:
            return await self._repo.insert_if_absent(doc)
        except Exception as exc:
            logger.warning(
                "Failed to persist notification (%s for %s): %s",
                event_type,
                grievance_id,
                type(exc).__name__,
            )
            return None, False

    async def _send_citizen_email_safely(
        self,
        *,
        notification_doc: dict[str, Any],
        citizen_doc: dict[str, Any],
        grievance_doc: dict[str, Any],
        event_type: NotificationEventType,
        notification_title: str,
        notification_message: str,
        additional_message: str,
    ) -> None:
        # Never duplicate an already-delivered email
        if notification_doc.get("email_delivery_status") == "sent":
            return

        # Respect account verification/active rules: never send to inactive or missing-email accounts
        if not citizen_doc.get("is_active", True):
            return
        if citizen_doc.get("email_verified") is False:
            return
        to_email = str(citizen_doc.get("email") or "").strip()
        if not to_email or "@" not in to_email:
            return

        now = datetime.now(timezone.utc)
        retry_count = int(notification_doc.get("email_retry_count", 0)) + 1
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_name = str(grievance_doc.get("assigned_department") or "Pending Assignment")
        g_status = str(grievance_doc.get("status") or "submitted")
        to_name = "Citizen" if protected(grievance_doc) else str(citizen_doc.get("full_name") or "Citizen")

        try:
            template_id = await self._emailjs.send_grievance_notification_email(
                to_email=to_email,
                to_name=to_name,
                notification_title=notification_title,
                notification_message=notification_message,
                grievance_id=gid,
                event_type=event_type,
                department_name=dept_name,
                grievance_status=g_status,
                event_date=now.strftime("%d %b %Y, %H:%M UTC"),
                additional_message=additional_message,
                tracking_url=self._build_tracking_url(gid),
            )
            await self._repo.update_email_delivery(
                notification_doc["notification_id"],
                {
                    "email_delivery_status": "sent",
                    "email_retry_count": retry_count,
                    "email_last_attempted_at": now,
                    "email_delivered_at": now,
                    "email_last_error": None,
                    "email_template_id_used": template_id,
                },
            )
        except (EmailJSConfigError, EmailJSDeliveryError, Exception) as exc:
            logger.warning(
                "Citizen email delivery failed (%s for %s): %s",
                event_type,
                gid,
                type(exc).__name__,
            )
            await self._repo.update_email_delivery(
                notification_doc["notification_id"],
                {
                    "email_delivery_status": "failed",
                    "email_retry_count": retry_count,
                    "email_last_attempted_at": now,
                    "email_last_error": str(exc)[:200],
                },
            )

    async def retry_failed_email(self, *, notification_id: str, grievance_doc: dict[str, Any]) -> bool:
        """Safely retry a failed citizen email without duplicating already-sent emails."""
        doc = await self._repo.get_by_id(notification_id)
        if doc is None or doc.get("recipient_role") != "citizen":
            return False
        if doc.get("email_delivery_status") == "sent":
            return True
        citizen = await self._auth_repo.get_user_by_id(doc["recipient_user_id"])
        if citizen is None:
            return False
        await self._send_citizen_email_safely(
            notification_doc=doc,
            citizen_doc=citizen,
            grievance_doc=grievance_doc,
            event_type=doc["event_type"],
            notification_title=doc["title"],
            notification_message=doc["message"],
            additional_message="Retry delivery via GrievanceGuard.",
        )
        updated = await self._repo.get_by_id(notification_id)
        return bool(updated and updated.get("email_delivery_status") == "sent")

    async def _list_active_staff(
        self, *, role: UserRole, department_id: str | None = None
    ) -> list[dict[str, Any]]:
        users, _, _ = await self._auth_repo.list_users(
            role=role,
            department_id=department_id,
            is_active=True,
            page=1,
            page_size=100,
        )
        return users

    # --- Event A: Grievance Submitted ---
    async def notify_grievance_submitted(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return

        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return

        title = "Grievance Submitted Successfully"
        message = (
            "Your grievance has been successfully registered in GrievanceGuard. "
            "You can track its progress using your grievance ID."
        )
        notif, created = await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="GRIEVANCE_SUBMITTED",
            title=title,
            message=message,
            idempotency_key=f"GRIEVANCE_SUBMITTED:{gid}:{citizen['user_id']}",
            metadata={"status": grievance_doc.get("status", "submitted")},
            expect_email=True,
        )
        if notif is not None and created:
            await self._send_citizen_email_safely(
                notification_doc=notif,
                citizen_doc=citizen,
                grievance_doc=grievance_doc,
                event_type="GRIEVANCE_SUBMITTED",
                notification_title=title,
                notification_message=message,
                additional_message=f"Tracking ID: {gid}",
            )

    async def notify_staff_assigned(
        self,
        grievance_doc: dict[str, Any],
        *,
        staff_user: dict[str, Any],
        is_reassignment: bool = False,
        assigned_by_name: str | None = None,
    ) -> None:
        """Send an in-app notification to the newly assigned staff member (no citizen email)."""
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_name = str(grievance_doc.get("assigned_department") or "Department")
        action_label = "reassigned" if is_reassignment else "assigned"
        by_suffix = f" by {assigned_by_name}" if assigned_by_name else ""
        await self._create_in_app_notification(
            recipient_user_id=str(staff_user["user_id"]),
            recipient_role=str(staff_user.get("role", "officer")),
            grievance_id=gid,
            event_type="OFFICER_ASSIGNED",
            title=f"Grievance {action_label.capitalize()}: {gid}",
            message=f"You have been {action_label} grievance {gid} ({dept_name}){by_suffix}.",
            idempotency_key=f"OFFICER_ASSIGNED:{gid}:{staff_user['user_id']}:{len(grievance_doc.get('assignment_history') or [])}",
            metadata={
                "department_id": grievance_doc.get("department_id"),
                "is_reassignment": is_reassignment,
            },
            expect_email=False,
        )

    # --- Event B: Department Assigned ---
    async def notify_department_assigned(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Assigned Department")
        if not dept_id and not grievance_doc.get("assigned_department"):
            return

        # 1. Citizen: in-app + 1 EmailJS email
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                title = "Department Assigned"
                message = (
                    f"Your grievance has been assigned to {dept_name} for further action."
                )
                notif, created = await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DEPARTMENT_ASSIGNED",
                    title=title,
                    message=message,
                    idempotency_key=f"DEPARTMENT_ASSIGNED:{gid}:{dept_id or dept_name}:{citizen['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=True,
                )
                if notif is not None and created:
                    await self._send_citizen_email_safely(
                        notification_doc=notif,
                        citizen_doc=citizen,
                        grievance_doc=grievance_doc,
                        event_type="DEPARTMENT_ASSIGNED",
                        notification_title=title,
                        notification_message=message,
                        additional_message=f"Assigned Department: {dept_name}",
                    )

        # Existing incident already has an operational assignment.
        if dept_id and not grievance_doc.get("followed_cluster_id"):
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="DEPARTMENT_ASSIGNED",
                    title="New Grievance Routed to Department",
                    message=f"Grievance {gid} has been assigned to {dept_name}.",
                    idempotency_key=f"DEPARTMENT_ASSIGNED:{gid}:{dept_id}:{staff['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=False,
                )

        # 3. Assigned officer when applicable: in-app ONLY (never email)
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            officer = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            if officer is not None and officer.get("role") == "officer" and officer.get("is_active", True):
                await self._create_in_app_notification(
                    recipient_user_id=officer["user_id"],
                    recipient_role="officer",
                    grievance_id=gid,
                    event_type="NEW_GRIEVANCE_ASSIGNED",
                    title="Grievance Assigned to You",
                    message=f"Grievance {gid} ({dept_name}) has been assigned for your review.",
                    idempotency_key=f"NEW_GRIEVANCE_ASSIGNED:{gid}:{officer['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=False,
                )

    # --- Event C: Grievance Escalated ---
    async def notify_grievance_escalated(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")

        citizen_id = grievance_doc.get("submitted_by_user_id")
        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                title = "Grievance Escalated"
                message = (
                    "Your grievance has been escalated for further attention. "
                    "You can track its latest status using the link below."
                )
                notif, created = await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="GRIEVANCE_ESCALATED",
                    title=title,
                    message=message,
                    idempotency_key=f"GRIEVANCE_ESCALATED:{gid}:{citizen['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=True,
                )
                if notif is not None and created:
                    await self._send_citizen_email_safely(
                        notification_doc=notif,
                        citizen_doc=citizen,
                        grievance_doc=grievance_doc,
                        event_type="GRIEVANCE_ESCALATED",
                        notification_title=title,
                        notification_message=message,
                        additional_message="Escalated for senior officer oversight.",
                    )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_ESCALATED",
                title="Grievance Escalated for Review",
                message=f"Grievance {gid} ({dept_name}) requires officer escalation review.",
                idempotency_key=f"GRIEVANCE_ESCALATED:{gid}:{officer['user_id']}",
                metadata={"department_id": dept_id, "department_name": dept_name},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_ESCALATED",
                    title="Department Grievance Escalated",
                    message=f"Grievance {gid} in {dept_name} has been escalated.",
                    idempotency_key=f"GRIEVANCE_ESCALATED:{gid}:{staff['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=False,
                )

    # --- Event D: SLA Risk / Breach (In-App Officers & Dept Staff ONLY) ---
    async def notify_sla_risk(
        self,
        *,
        grievance_id: str,
        sla_status: str,
        department_id: str | None,
        assigned_department: str | None,
        overdue_hours: float = 0.0,
    ) -> None:
        event_type: NotificationEventType = "SLA_BREACHED" if sla_status == "BREACHED" else "SLA_AT_RISK"
        title = "SLA Breached Alert" if sla_status == "BREACHED" else "SLA At Risk Alert"
        dept_label = assigned_department or "Assigned Department"
        message = (
            f"Grievance {grievance_id} ({dept_label}) has exceeded its SLA deadline ({overdue_hours}h overdue)."
            if sla_status == "BREACHED"
            else f"Grievance {grievance_id} ({dept_label}) is approaching its SLA deadline."
        )

        officers = await self._list_active_staff(role="officer")
        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=grievance_id,
                event_type=event_type,
                title=title,
                message=message,
                idempotency_key=f"{event_type}:{grievance_id}:{officer['user_id']}",
                metadata={"department_id": department_id, "overdue_hours": overdue_hours},
                expect_email=False,
            )

        if department_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(department_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=grievance_id,
                    event_type=event_type,
                    title=title,
                    message=message,
                    idempotency_key=f"{event_type}:{grievance_id}:{staff['user_id']}",
                    metadata={"department_id": department_id, "overdue_hours": overdue_hours},
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

        # 3. Assigned officer when applicable: in-app ONLY (never email)
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            officer = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            if officer is not None and officer.get("role") == "officer" and officer.get("is_active", True):
                await self._create_in_app_notification(
                    recipient_user_id=officer["user_id"],
                    recipient_role="officer",
                    grievance_id=gid,
                    event_type="NEW_GRIEVANCE_ASSIGNED",
                    title="Grievance Assigned to You",
                    message=f"Grievance {gid} ({dept_name}) has been assigned for your review.",
                    idempotency_key=f"NEW_GRIEVANCE_ASSIGNED:{gid}:{officer['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

        # 3. Relevant department staff: in-app ONLY
        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_ESCALATED",
                    title="Department Grievance Escalated",
                    message=f"Grievance {gid} in {dept_name} has been escalated.",
                    idempotency_key=f"GRIEVANCE_ESCALATED:{gid}:{staff['user_id']}",
                    metadata={"department_id": dept_id, "department_name": dept_name},
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

        if department_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(department_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=grievance_id,
                    event_type=event_type,
                    title=title,
                    message=message,
                    idempotency_key=f"{event_type}:{grievance_id}:{staff['user_id']}",
                    metadata={"department_id": department_id, "overdue_hours": overdue_hours},
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

    # --- Additional Lifecycle Events (In-App Only) ---
    async def notify_lifecycle_event(
        self,
        *,
        event_type: NotificationEventType,
        grievance_doc: dict[str, Any],
        title: str,
        message: str,
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type=event_type,
                    title=title,
                    message=message,
                    idempotency_key=f"{event_type}:{gid}:{citizen['user_id']}",
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

    # --- Phase 14: Citizen-Verified Resolution, Confirmation & Dispute (In-App Only) ---
    async def notify_resolution_awaiting_confirmation(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        citizen_id = grievance_doc.get("submitted_by_user_id")
        if not citizen_id:
            return
        citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
        if citizen is None or citizen.get("role") != "citizen":
            return
        await self._create_in_app_notification(
            recipient_user_id=citizen["user_id"],
            recipient_role="citizen",
            grievance_id=gid,
            event_type="RESOLUTION_AWAITING_CONFIRMATION",
            title="Resolution Awaiting Your Confirmation",
            message=(
                f"An officer has proposed a resolution for grievance {gid}. "
                "Please confirm if resolved or dispute to reopen."
            ),
            idempotency_key=f"RESOLUTION_AWAITING_CONFIRMATION:{gid}:v{attempt_number}:{citizen['user_id']}",
            metadata={"attempt_number": attempt_number},
            expect_email=False,
        )

    async def notify_resolution_confirmed(self, grievance_doc: dict[str, Any]) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="RESOLUTION_CONFIRMED",
                title="Citizen Confirmed Resolution",
                message=f"Citizen confirmed the resolution for grievance {gid}. Case is now closed.",
                idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{officer['user_id']}",
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="RESOLUTION_CONFIRMED",
                    title="Citizen Confirmed Resolution",
                    message=f"Citizen confirmed the resolution for grievance {gid}.",
                    idempotency_key=f"RESOLUTION_CONFIRMED:{gid}:{staff['user_id']}",
                    expect_email=False,
                )

    async def notify_resolution_disputed(
        self, grievance_doc: dict[str, Any], *, attempt_number: int = 1
    ) -> None:
        gid = str(grievance_doc.get("grievance_id") or "")
        dept_id = grievance_doc.get("department_id")
        dept_name = str(grievance_doc.get("assigned_department") or "Responsible Department")
        citizen_id = grievance_doc.get("submitted_by_user_id")

        if citizen_id:
            citizen = await self._auth_repo.get_user_by_id(str(citizen_id))
            if citizen is not None and citizen.get("role") == "citizen":
                await self._create_in_app_notification(
                    recipient_user_id=citizen["user_id"],
                    recipient_role="citizen",
                    grievance_id=gid,
                    event_type="DISPUTE_REGISTERED",
                    title="Dispute Registered & Grievance Reopened",
                    message=(
                        f"Your dispute for grievance {gid} has been registered. "
                        "The grievance has been reopened and escalated for review."
                    ),
                    idempotency_key=f"DISPUTE_REGISTERED:{gid}:v{attempt_number}:{citizen['user_id']}",
                    metadata={"attempt_number": attempt_number},
                    expect_email=False,
                )

        assigned_officer_id = grievance_doc.get("assigned_staff_user_id")
        if assigned_officer_id:
            off = await self._auth_repo.get_user_by_id(str(assigned_officer_id))
            officers = [off] if off and off.get("role") == "officer" and off.get("is_active", True) else []
        else:
            officers = await self._list_active_staff(role="officer")

        for officer in officers:
            await self._create_in_app_notification(
                recipient_user_id=officer["user_id"],
                recipient_role="officer",
                grievance_id=gid,
                event_type="GRIEVANCE_REOPENED",
                title="Citizen Disputed Resolution — Reopened & Escalated",
                message=f"Citizen disputed resolution for {gid} ({dept_name}). Reopened and escalated.",
                idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{officer['user_id']}",
                metadata={"attempt_number": attempt_number, "department_id": dept_id},
                expect_email=False,
            )

        if dept_id:
            dept_users = await self._list_active_staff(
                role="department_user", department_id=str(dept_id)
            )
            for staff in dept_users:
                await self._create_in_app_notification(
                    recipient_user_id=staff["user_id"],
                    recipient_role="department_user",
                    grievance_id=gid,
                    event_type="GRIEVANCE_REOPENED",
                    title="Citizen Disputed Resolution — Reopened & Escalated",
                    message=f"Citizen disputed resolution for {gid}. Reopened and escalated.",
                    idempotency_key=f"GRIEVANCE_REOPENED:{gid}:v{attempt_number}:{staff['user_id']}",
                    metadata={"attempt_number": attempt_number, "department_id": dept_id},
                    expect_email=False,
                )

    # --- Query & Read Operations ---
    async def list_for_user(
        self,
        *,
        recipient_user_id: str,
        unread_only: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> NotificationListResponse:
        items, total, total_pages = await self._repo.list_for_user(
            recipient_user_id=recipient_user_id,
            unread_only=unread_only,
            page=page,
            page_size=page_size,
        )
        unread = await self._repo.count_unread(recipient_user_id)
        return NotificationListResponse(
            items=[_to_notification_response(d) for d in items],
            total=total,
            unread_count=unread,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_unread_count(self, recipient_user_id: str) -> int:
        return await self._repo.count_unread(recipient_user_id)

    async def mark_read(
        self, *, notification_id: str, recipient_user_id: str
    ) -> NotificationResponse | None:
        updated = await self._repo.mark_read(
            notification_id=notification_id, recipient_user_id=recipient_user_id
        )
        return _to_notification_response(updated) if updated else None

    async def mark_all_read(self, *, recipient_user_id: str) -> int:
        return await self._repo.mark_all_read(recipient_user_id=recipient_user_id)

    async def list_all_admin(
        self,
        *,
        event_type: str | None = None,
        email_delivery_status: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminNotificationListResponse:
        items, total, total_pages = await self._repo.list_all_admin(
            event_type=event_type,
            email_delivery_status=email_delivery_status,
            page=page,
            page_size=page_size,
        )
        return AdminNotificationListResponse(
            items=[_to_admin_monitoring_item(d) for d in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )
