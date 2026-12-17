"""Dedicated EmailJS REST API client exclusively for password-reset emails."""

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

    def validate_configured(self) -> None:
        if not self._settings.emailjs_enabled:
            raise EmailJSConfigError("EmailJS delivery is disabled.")
        missing = [
            name
            for name, val in (
                ("EMAILJS_SERVICE_ID", self._settings.emailjs_service_id),
                ("EMAILJS_TEMPLATE_ID", self._settings.emailjs_template_id),
                ("EMAILJS_PUBLIC_KEY", self._settings.emailjs_public_key),
                ("EMAILJS_PRIVATE_KEY", self._settings.emailjs_private_key),
                ("EMAILJS_API_URL", self._settings.emailjs_api_url),
            )
            if not (val and str(val).strip())
        ]
        if missing:
            raise EmailJSConfigError(
                f"EmailJS is enabled but missing configuration: {', '.join(missing)}"
            )

    async def send_password_reset_email(
        self,
        *,
        to_email: str,
        user_name: str,
        reset_link: str,
        expiry_minutes: int,
    ) -> None:
        """Send a password-reset email via the official EmailJS REST API."""
        self.validate_configured()

        payload = {
            "service_id": self._settings.emailjs_service_id,
            "template_id": self._settings.emailjs_template_id,
            "user_id": self._settings.emailjs_public_key,
            "accessToken": self._settings.emailjs_private_key,
            "template_params": {
                "to_email": to_email,
                "user_name": user_name,
                "reset_link": reset_link,
                "expiry_minutes": expiry_minutes,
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
