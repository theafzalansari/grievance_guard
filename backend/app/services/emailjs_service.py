"""Dedicated EmailJS REST API client for authentication (OTP + password reset) and citizen grievance notifications."""

from __future__ import annotations

import logging

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)


class EmailJSConfigError(RuntimeError):
    """Raised when EmailJS is enabled but missing required configuration."""


class EmailJSDeliveryError(RuntimeError):
    """Raised when EmailJS fails to deliver the password-reset email."""


class EmailJSService:
    """Async EmailJS sender restricted to password-reset notifications."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def validate_configured(self) -> tuple[str, str]:
        """Validate EmailJS settings for authentication emails (registration OTP + password reset)."""
        if not self._settings.emailjs_enabled or not self._settings.emailjs_auth_enabled:
            raise EmailJSConfigError("EmailJS authentication email delivery is disabled.")
        template_id = (
            self._settings.emailjs_template_auth
            or self._settings.emailjs_template_id
            or ""
        ).strip()
        missing = [
            name
            for name, val in (
                ("EMAILJS_SERVICE_ID", self._settings.emailjs_service_id),
                ("EMAILJS_TEMPLATE_AUTH", template_id),
                ("EMAILJS_PUBLIC_KEY", self._settings.emailjs_public_key),
                ("EMAILJS_PRIVATE_KEY", self._settings.emailjs_private_key),
                ("EMAILJS_API_URL", self._settings.emailjs_api_url),
            )
            if not (val and str(val).strip())
        ]
        if missing:
            raise EmailJSConfigError(
                f"EmailJS auth delivery is enabled but missing configuration: {', '.join(missing)}"
            )
        return str(self._settings.emailjs_service_id).strip(), template_id

    async def send_password_reset_email(
        self,
        *,
        to_email: str,
        user_name: str,
        reset_link: str,
        expiry_minutes: int,
    ) -> None:
        """Send a password-reset email via the shared authentication EmailJS template."""
        service_id, template_id = self.validate_configured()

        payload = {
            "service_id": service_id,
            "template_id": template_id,
            "user_id": self._settings.emailjs_public_key,
            "accessToken": self._settings.emailjs_private_key,
            "template_params": {
                "email_subject": "GrievanceGuard — Reset Your Password",
                "email_heading": "Reset Your GrievanceGuard Password",
                "to_email": str(to_email or ""),
                "to_name": str(user_name or "User"),
                "user_name": str(user_name or "User"),
                "message": (
                    f"We received a request to reset your password. Use the link below "
                    f"to choose a new password. This link expires in {expiry_minutes} minutes."
                ),
                "auth_title": "Reset Your GrievanceGuard Password",
                "auth_message": (
                    f"We received a request to reset your password. Use the button or link below "
                    f"to choose a new password. This link expires in {expiry_minutes} minutes."
                ),
                "otp": "",
                "otp_expiry": "",
                "otp_label": "",
                "otp_code": "",
                "expiry_minutes": expiry_minutes,
                "action_url": reset_link,
                "action_label": "Reset Password",
                "reset_link": reset_link,
                "security_note": (
                    "If you did not request a password reset, please ignore this email. "
                    "Your password will remain unchanged."
                ),
            },
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.emailjs_timeout_seconds) as client:
                response = await client.post(
                    self._settings.emailjs_api_url,
                    json=payload,
                    headers={"Content-Type": "application/json"},
                )
        except httpx.TimeoutException as exc:
            logger.warning("EmailJS password-reset request timed out.")
            raise EmailJSDeliveryError("Email service timed out.") from exc
        except httpx.HTTPError as exc:
            logger.warning("EmailJS password-reset network error: %s", type(exc).__name__)
            raise EmailJSDeliveryError("Email service is unavailable.") from exc

        if response.status_code < 200 or response.status_code >= 300:
            logger.warning("EmailJS returned HTTP %s for password reset.", response.status_code)
            raise EmailJSDeliveryError("Email service rejected the delivery request.")

    def validate_grievance_notifications_configured(self) -> str:
        """Validate EmailJS settings for citizen grievance notification emails."""
        if not self._settings.emailjs_enabled or not self._settings.emailjs_notifications_enabled:
            raise EmailJSConfigError("EmailJS grievance notification delivery is disabled.")
        missing = [
            name
            for name, val in (
                ("EMAILJS_SERVICE_ID", self._settings.emailjs_service_id),
                (
                    "EMAILJS_TEMPLATE_GRIEVANCE_NOTIFICATIONS",
                    self._settings.emailjs_template_grievance_notifications,
                ),
                ("EMAILJS_PUBLIC_KEY", self._settings.emailjs_public_key),
                ("EMAILJS_PRIVATE_KEY", self._settings.emailjs_private_key),
                ("EMAILJS_API_URL", self._settings.emailjs_api_url),
            )
            if not (val and str(val).strip())
        ]
        if missing:
            raise EmailJSConfigError(
                f"EmailJS grievance notifications missing configuration: {', '.join(missing)}"
            )
        return str(self._settings.emailjs_template_grievance_notifications).strip()

    async def send_grievance_notification_email(
        self,
        *,
        to_email: str,
        to_name: str,
        notification_title: str,
        notification_message: str,
        grievance_id: str,
        event_type: str,
        department_name: str,
        grievance_status: str,
        event_date: str,
        additional_message: str,
        tracking_url: str,
    ) -> str:
        """Send a citizen grievance email using the single unified EmailJS template.

        Returns the template ID used. Never logs private keys or full payloads.
        """
        template_id = self.validate_grievance_notifications_configured()

        payload = {
            "service_id": self._settings.emailjs_service_id,
            "template_id": template_id,
            "user_id": self._settings.emailjs_public_key,
            "accessToken": self._settings.emailjs_private_key,
            "template_params": {
                "email_subject": f"GrievanceGuard — {notification_title or 'Grievance Update'}",
                "to_email": str(to_email or ""),
                "to_name": str(to_name or "Citizen"),
                "notification_title": str(notification_title or "Grievance Update"),
                "notification_message": str(notification_message or ""),
                "otp_label": "",
                "otp_code": "",
                "grievance_id": str(grievance_id or ""),
                "event_type": str(event_type or ""),
                "department_name": str(department_name or "Pending Assignment"),
                "grievance_status": str(grievance_status or "submitted"),
                "event_date": str(event_date or ""),
                "additional_message": str(additional_message or ""),
                "tracking_url": str(tracking_url or ""),
            },
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.emailjs_timeout_seconds) as client:
                response = await client.post(
                    self._settings.emailjs_api_url,
                    json=payload,
                    headers={"Content-Type": "application/json"},
                )
        except httpx.TimeoutException as exc:
            logger.warning("EmailJS grievance notification request timed out.")
            raise EmailJSDeliveryError("Email service timed out.") from exc
        except httpx.HTTPError as exc:
            logger.warning(
                "EmailJS grievance notification network error: %s", type(exc).__name__
            )
            raise EmailJSDeliveryError("Email service is unavailable.") from exc

        if response.status_code < 200 or response.status_code >= 300:
            logger.warning(
                "EmailJS returned HTTP %s for grievance notification (%s).",
                response.status_code,
                event_type,
            )
            raise EmailJSDeliveryError("Email service rejected the delivery request.")

        return template_id

    def validate_otp_configured(self) -> tuple[str, str]:
        """Validate EmailJS settings for citizen registration OTP delivery using EMAILJS_TEMPLATE_AUTH."""
        return self.validate_configured()

    async def send_registration_otp_email(
        self,
        *,
        to_email: str,
        to_name: str,
        otp_code: str,
        expiry_minutes: int,
    ) -> tuple[str, str]:
        """Send a citizen registration OTP email using the shared authentication EmailJS template.

        Returns `(service_id, template_id)`. Never logs OTP codes or private keys.
        """
        service_id, template_id = self.validate_otp_configured()

        payload = {
            "service_id": service_id,
            "template_id": template_id,
            "user_id": self._settings.emailjs_public_key,
            "accessToken": self._settings.emailjs_private_key,
            "template_params": {
                "email_subject": "GrievanceGuard — Verify Your Citizen Registration",
                "email_heading": "Verify Your Citizen Registration",
                "to_email": str(to_email or ""),
                "to_name": str(to_name or "Citizen"),
                "user_name": str(to_name or "Citizen"),
                "message": (
                    f"Use the 6-digit verification code below to activate your GrievanceGuard "
                    f"citizen account. Never share this code with anyone."
                ),
                "auth_title": "Verify Your Citizen Registration",
                "auth_message": (
                    f"Use the 6-digit verification code below to activate your GrievanceGuard "
                    f"citizen account. This code expires in {expiry_minutes} minutes."
                ),
                "otp": str(otp_code),
                "otp_expiry": f"This verification code expires in {expiry_minutes} minutes.",
                "otp_label": "Your 6-Digit Verification Code",
                "otp_code": str(otp_code),
                "expiry_minutes": expiry_minutes,
                "action_url": "",
                "action_label": "",
                "reset_link": "",
                "security_note": (
                    "Never share this verification code with anyone. "
                    "If you did not request registration, you can safely ignore this email."
                ),
            },
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.emailjs_timeout_seconds) as client:
                response = await client.post(
                    self._settings.emailjs_api_url,
                    json=payload,
                    headers={"Content-Type": "application/json"},
                )
        except httpx.TimeoutException as exc:
            logger.warning("EmailJS registration OTP request timed out.")
            raise EmailJSDeliveryError("Email service timed out.") from exc
        except httpx.HTTPError as exc:
            logger.warning("EmailJS registration OTP network error: %s", type(exc).__name__)
            raise EmailJSDeliveryError("Email service is unavailable.") from exc

        if response.status_code < 200 or response.status_code >= 300:
            logger.warning(
                "EmailJS returned HTTP %s for registration OTP: %s",
                response.status_code,
                response.text[:200],
            )
            raise EmailJSDeliveryError("Email service rejected the delivery request.")

        return service_id, template_id
