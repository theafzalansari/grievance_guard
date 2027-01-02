"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_EVIDENCE_AGE_HOURS = 5 * 24
BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parents[1]
ROOT_ENV_PATH = ROOT_DIR / ".env"
BACKEND_ENV_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    """Typed application settings for GrievanceGuard API."""

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_ENV_PATH), str(BACKEND_ENV_PATH)),
        env_file_encoding="utf-8-sig",
        extra="ignore",
    )

    app_name: str = Field(default="GrievanceGuard API")
    app_env: str = Field(default="development")
    app_version: str = Field(default="0.1.0")
    api_host: str = Field(default="0.0.0.0")
    api_port: int = Field(default=8000)
    cors_origins: str = Field(default="http://localhost:5173")

    mongodb_uri: str | None = Field(default=None)
    mongodb_database: str = Field(
        default="grievance_guard",
        validation_alias=AliasChoices("MONGODB_DATABASE", "MONGODB_DB_NAME"),
    )

    dataset_ingestion_enabled: bool = Field(default=True)
    datasets_dir: str | None = Field(default=None)

    gemini_api_key: str | None = Field(default=None)
    gemini_model: str = Field(default="gemini-3.5-flash-lite")
    gemini_timeout_seconds: float = Field(default=20.0, ge=1.0, le=120.0)

    rag_enabled: bool = Field(default=True)
    rag_embedding_timeout_seconds: float = Field(default=6.0, ge=1.0, le=60.0)

    langfuse_public_key: str | None = Field(default=None)
    langfuse_secret_key: str | None = Field(default=None)
    langfuse_host: str = Field(default="https://cloud.langfuse.com")
    langfuse_enabled: bool = Field(default=True)

    analysis_token_secret: str | None = Field(default=None)
    analysis_token_ttl_seconds: int = Field(default=1800, ge=60, le=86400)

    stt_max_audio_bytes: int = Field(default=5_000_000, ge=10_000, le=25_000_000)
    stt_max_duration_seconds: float = Field(default=90.0, ge=5.0, le=300.0)
    stt_min_duration_seconds: float = Field(default=0.5, ge=0.1, le=5.0)
    stt_timeout_seconds: float = Field(default=45.0, ge=5.0, le=120.0)

    # Phase 8: SLA Intelligence, Duplicate Detection & Incident Clustering
    sla_at_risk_ratio: float = Field(default=0.75, ge=0.1, le=0.99)
    sla_at_risk_hours_threshold: float = Field(default=24.0, ge=1.0, le=168.0)
    # Phase 15: Predictive SLA Intelligence & Holistic Priority Engine
    sla_prediction_min_samples_taluka: int = Field(default=3, ge=1, le=100)
    sla_prediction_min_samples_district: int = Field(default=5, ge=1, le=100)
    sla_prediction_min_samples_category: int = Field(default=5, ge=1, le=100)
    sla_early_warning_ratio: float = Field(default=0.65, ge=0.1, le=0.99)
    sla_high_risk_ratio: float = Field(default=0.85, ge=0.1, le=0.99)
    sla_prediction_model_version: str = Field(default="hist-median-v1")
    priority_scoring_version: str = Field(default="holistic-v1")
    field_demo_enabled: bool = False
    sla_scheduler_enabled: bool = Field(default=True)
    sla_scheduler_interval_seconds: int = Field(default=300, ge=30, le=86400)
    cluster_similarity_threshold: float = Field(default=0.78, ge=0.3, le=0.99)
    duplicate_similarity_threshold: float = Field(default=0.82, ge=0.3, le=0.99)
    gis_search_url: str | None = None
    cluster_time_window_days: int = Field(default=30, ge=1, le=365)

    # Phase 10: Authentication, RBAC & Session Security
    auth_secret_key: str | None = Field(default=None)
    auth_access_token_ttl_seconds: int = Field(default=900, ge=60, le=7200)
    auth_refresh_token_ttl_seconds: int = Field(default=604800, ge=3600, le=2592000)
    auth_cookie_secure: bool = Field(default=False)
    auth_cookie_samesite: Literal["lax", "strict", "none"] = Field(default="lax")
    auth_login_rate_limit_max_attempts: int = Field(default=10, ge=3, le=100)
    auth_login_rate_limit_window_seconds: int = Field(default=300, ge=30, le=3600)
    auth_required_for_officer_routes: bool = Field(default=True)
    initial_admin_email: str | None = Field(default=None)
    initial_admin_password: str | None = Field(default=None)
    initial_admin_name: str = Field(default="System Administrator")

    # Phase 11 / Final EmailJS Configuration (1 Gmail service + 2 templates: Auth & Notifications)
    frontend_base_url: str = Field(default="http://localhost:5173")
    emailjs_enabled: bool = Field(default=False)
    emailjs_auth_enabled: bool = Field(default=False)
    emailjs_notifications_enabled: bool = Field(default=False)
    emailjs_service_id: str | None = Field(default=None)
    emailjs_template_auth: str | None = Field(default=None)
    emailjs_template_id: str | None = Field(default=None)
    emailjs_template_grievance_notifications: str | None = Field(default=None)
    emailjs_public_key: str | None = Field(default=None)
    emailjs_private_key: str | None = Field(default=None)
    emailjs_api_url: str = Field(default="https://api.emailjs.com/api/v1.0/email/send")
    emailjs_timeout_seconds: float = Field(default=10.0, ge=1.0, le=60.0)
    password_reset_token_ttl_minutes: int = Field(default=30, ge=5, le=120)
    password_reset_rate_limit_max_attempts: int = Field(default=5, ge=2, le=50)
    password_reset_rate_limit_window_seconds: int = Field(default=900, ge=60, le=3600)

    # Voice Companion USP: Groq STT & Conversational AI + Edge TTS
    groq_api_key: str | None = Field(default=None)
    groq_chat_model: str = Field(default="openai/gpt-oss-120b")
    groq_stt_model: str = Field(default="whisper-large-v3-turbo")
    voice_companion_enabled: bool = Field(default=True)
    voice_tts_provider: str = Field(default="edge_tts")
    groq_timeout_seconds: float = Field(default=30.0, ge=5.0, le=120.0)
    voice_rate_limit_max_attempts: int = Field(default=30, ge=5, le=200)
    voice_rate_limit_window_seconds: int = Field(default=60, ge=10, le=600)

    # Advisory AI-Generated Image Screening (disabled by default until privacy approval)
    ai_image_detection_enabled: bool = Field(default=False)
    ai_image_detection_timeout_seconds: float = Field(default=10.0, ge=1.0, le=60.0)
    ai_image_detection_max_images_per_side: int = Field(default=3, ge=1, le=5)

    # Hybrid Supabase Storage for Image & Video Evidence
    supabase_url: str | None = Field(default=None)
    supabase_secret_key: str | None = Field(default=None)
    supabase_storage_bucket: str = Field(default="grievance-evidence")
    supabase_storage_enabled: bool = Field(default=False)
    supabase_storage_timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)
    evidence_signed_url_ttl_seconds: int = Field(default=300, ge=30, le=3600)
    evidence_probe_timeout_seconds: float = Field(default=3.0, ge=0.5, le=15.0)
    max_evidence_age_hours: float = Field(default=DEFAULT_EVIDENCE_AGE_HOURS, ge=0.1, le=168.0)
    strict_reject_stale_evidence: bool = Field(default=False)

    # Rate Limiting (slowapi) — disabled automatically under pytest
    rate_limit_enabled: bool = Field(default=True)

    # Phase 16: Agentic Action Layer & Outgoing Webhooks
    webhooks_enabled: bool = Field(default=False)
    webhook_endpoint_url: str | None = Field(default=None)
    webhook_signing_secret: str | None = Field(default=None)
    webhook_timeout_seconds: float = Field(default=5.0, ge=1.0, le=30.0)
    webhook_max_retries: int = Field(default=2, ge=0, le=5)
    langfuse_project_id: str | None = Field(default=None)
    langfuse_public_traces_enabled: bool = Field(default=False)

    # Citizen Registration OTP Verification
    registration_otp_mode: Literal["database", "hashed", "emailjs"] = Field(default="database")
    registration_otp_expiry_minutes: int = Field(default=5, ge=1, le=60)
    registration_otp_max_attempts: int = Field(default=5, ge=1, le=20)
    registration_otp_resend_cooldown_seconds: int = Field(default=60, ge=5, le=600)
    registration_otp_max_resends: int = Field(default=3, ge=1, le=10)

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        origins = (origin.strip() for origin in self.cors_origins.split(","))
        return [origin for origin in origins if origin and origin != "*"]

    @property
    def resolved_datasets_dir(self) -> Path:
        """Return configured datasets directory or default repository Database/ path."""
        if self.datasets_dir:
            return Path(self.datasets_dir)
        return BACKEND_DIR.parent / "Database"


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
