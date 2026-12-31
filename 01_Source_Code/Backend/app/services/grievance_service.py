"""Business logic service for grievance CRUD and controlled status lifecycle."""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import logging
import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any

from app.services.nearby import REFERENCE_LENGTH
from app.ai.ai_image_detection_schemas import (
    AI_IMAGE_DISCLAIMER,
    ALLOWED_DETECTION_MIME_TYPES,
    AIImageDetectionAttachmentItem,
    AIImageDetectionResponse,
    AIImageDetectionResult,
    is_valid_image_bytes,
)

from app.database.grievance_repository import DuplicateGrievanceIdError, GrievanceRepository, ReviewRequiredError
from app.database.reference_repository import ReferenceRepository
from app.models.grievance import (
    ALLOWED_STATUS_TRANSITIONS,
    MAX_ATTACHMENT_BYTES,
    MAX_EVIDENCE_IMAGE_BYTES,
    EvidenceMediaItem,
    GrievanceAttachment,
    GrievanceDocument,
    GrievanceStatus,
)
from app.policies.analysis_token import (
    AnalysisTokenClaims,
    InvalidAnalysisTokenError,
    verify_analysis_token,
)
from app.schemas.auth import UserPublicResponse
from app.schemas.grievance import (
    CitizenConfirmResolutionRequest,
    CitizenDisputeResolutionRequest,
    EvidenceSignedUrlItem,
    EvidenceSignedUrlsResponse,
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    GrievanceStatusUpdateRequest,
    GrievanceUpdateRequest,
    LocationSchema,
    ProposeResolutionRequest,
)
from app.services.evidence_storage_service import (
    MAX_IMAGES_PER_SUBMISSION,
    MAX_VIDEOS_PER_SUBMISSION,
    PreparedEvidenceFile,
    EvidenceStorageService,
    EvidenceStorageUnavailableError,
    EvidenceValidationError,
)
from app.services.evidence_integrity_service import (
    CaptureSource,
    EvidenceImageError,
    EvidenceIntegrityService,
)

from app.services.priority_service import PriorityScoringService

if TYPE_CHECKING:
    from app.ai.ai_image_detection_service import AIImageDetectionService
    from app.ai.image_check_service import BeforeAfterImageCheckService
    from app.services.action_dispatcher import ActionDispatcher
    from app.services.audit_service import AuditService
    from app.services.cluster_service import ClusterService
    from app.services.notification_service import NotificationService
    from app.services.sla_service import SlaService

from app.services.identity import VERSION, clean_history, protected, redact

logger = logging.getLogger(__name__)


class GrievanceNotFoundError(LookupError):
    """Raised when a requested grievance_id does not exist."""


class InvalidReferenceError(ValueError):
    """Raised when a supplied category_id or department_id does not exist in reference data."""


class InvalidStatusTransitionError(ValueError):
    """Raised when a requested status transition is not permitted."""


class ConflictStateError(ValueError):
    """Raised on stale, duplicate, or concurrent conflicting state transitions."""


class OwnershipError(PermissionError):
    """Raised when an authenticated user is not the owner of the grievance."""


def _to_grievance_response(doc: dict[str, Any]) -> GrievanceResponse:
    """Map a MongoDB document into a public/operational GrievanceResponse."""
    if protected(doc):
        doc = dict(doc)
        for field in ("assignment_history", "resolution_history", "progress_notes"):
            doc[field] = clean_history(doc.get(field) or [], doc.get("submitted_by_user_id"))
        doc["potential_duplicates"] = []
        for key in ("title", "description", "complaint_text", "dispute_explanation", "dispute_reason"):
            doc[key] = redact(doc.get(key), doc.get("submitted_by_user_id"))
        doc["attachments"] = [dict(a, filename="evidence", id=f"attachment-{n}")
                              for n, a in enumerate(doc.get("attachments") or [])]
        doc["complaint_evidence"] = [dict(a, original_filename="evidence")
                                     for a in doc.get("complaint_evidence") or []]
    location_data = doc.get("location", {})
    created_at = doc["created_at"]
    submission_date = doc.get("submission_date", created_at)
    return GrievanceResponse(
        grievance_id=doc["grievance_id"],
        title=doc["title"],
        description=doc["description"],
        complaint_text=doc.get("complaint_text") or doc["description"],
        attachments=doc.get("attachments", []),
        complaint_evidence=doc.get("complaint_evidence", []),
        language=doc["language"],
        category_id=doc.get("category_id"),
        category=doc["category"],
        subcategory=doc.get("subcategory"),
        department_id=doc.get("department_id"),
        assigned_department=doc.get("assigned_department"),
        location=LocationSchema(
            district=location_data["district"],
            taluka=location_data["taluka"],
            village_or_city=location_data["village_or_city"],
        ),
        broad_location_taluka=doc.get("broad_location_taluka") or location_data.get("taluka"),
        broad_location_locality=(
            doc.get("broad_location_locality") or location_data.get("village_or_city")
        ),
        urgency=doc.get("urgency", "medium"),
        severity=doc.get("severity", "medium"),
        priority=doc.get("priority", "medium"),
        affected_population=doc.get("affected_population"),
        status=doc["status"],
        requires_human_review=bool(doc.get("requires_human_review", False)),
        routing_decision=doc.get("routing_decision"),
        is_sensitive=bool(doc.get("is_sensitive", False)),
        identity_hiding_required=bool(doc.get("identity_hiding_required", False)),
        auto_resolution_allowed=bool(doc.get("auto_resolution_allowed", False)),
        submission_date=submission_date,
        created_at=created_at,
        updated_at=doc["updated_at"],
        potential_duplicates=doc.get("potential_duplicates", []),
        followed_cluster_id=doc.get("followed_cluster_id"),
        follow_cluster_status=doc.get("follow_cluster_status"),
        follow_cluster_message=("Your grievance was filed independently. Check tracking for current progress."
                                if doc.get("follow_cluster_status") == "failed" else None),
        identity_protected=protected(doc),
        submitted_by_user_id=None if protected(doc) else doc.get("submitted_by_user_id"),
        assigned_staff_user_id=doc.get("assigned_staff_user_id"),
        assignment_history=doc.get("assignment_history", []),
        progress_notes=doc.get("progress_notes", []),
        resolution_note=doc.get("resolution_note"),
        resolution_proposed_by_user_id=doc.get("resolution_proposed_by_user_id"),
        resolution_proposed_by_name=doc.get("resolution_proposed_by_name"),
        resolution_proposed_at=doc.get("resolution_proposed_at"),
        resolution_attachments=doc.get("resolution_attachments", []),
        resolution_evidence=doc.get("resolution_evidence", []),
        resolution_image_check=doc.get("resolution_image_check"),

        resolution_history=[
            {
                key: value
                for key, value in attempt.items()
                if key != "ai_image_detection"
            }
            for attempt in (doc.get("resolution_history") or [])
            if isinstance(attempt, dict)
        ],

        citizen_confirmation_status=doc.get("citizen_confirmation_status"),
        citizen_confirmed_at=doc.get("citizen_confirmed_at"),
        dispute_reason=doc.get("dispute_reason"),
        dispute_explanation=doc.get("dispute_explanation"),
        disputed_at=doc.get("disputed_at"),
        reopened_count=int(doc.get("reopened_count", 0)),
        reopened_at=doc.get("reopened_at"),
        escalation_reason=doc.get("escalation_reason"),
        **_extract_priority_and_sla_fields(doc),
    )


def _extract_priority_and_sla_fields(doc: dict[str, Any]) -> dict[str, Any]:
    if isinstance(doc.get("priority_score"), int) and doc.get("priority_explanation"):
        return {
            "priority_score": doc.get("priority_score"),
            "priority_band": doc.get("priority_band"),
            "priority_explanation": doc.get("priority_explanation"),
            "sla_prediction": doc.get("sla_prediction"),
            "latest_sla_alert_at": doc.get("latest_sla_alert_at"),
        }
    evaluated = PriorityScoringService().evaluate_document(doc)
    return {
        "priority_score": evaluated.priority_score,
        "priority_band": evaluated.priority_band,
        "priority_explanation": evaluated.model_dump(mode="json"),
        "sla_prediction": doc.get("sla_prediction"),
        "latest_sla_alert_at": doc.get("latest_sla_alert_at"),
    }


class SubmissionConflict(ValueError):
    """A submission key was reused with different content."""


class GrievanceService:
    """Coordinates grievance creation, validation, retrieval, updates, and status transitions."""

    def __init__(
        self,
        repository: GrievanceRepository,
        reference_repository: ReferenceRepository | None = None,
        audit_service: AuditService | None = None,
        cluster_service: ClusterService | None = None,
        notification_service: NotificationService | None = None,
        sla_service: SlaService | None = None,
        action_dispatcher: ActionDispatcher | None = None,
        image_check_service: BeforeAfterImageCheckService | None = None,
        ai_image_detection_service: AIImageDetectionService | None = None,
        evidence_storage_service: EvidenceStorageService | None = None,
        evidence_integrity_service: EvidenceIntegrityService | None = None,
    ) -> None:
        self._repository = repository
        self._reference_repo = reference_repository
        self._audit = audit_service
        self._cluster = cluster_service
        self._notifications = notification_service
        self._sla = sla_service
        self._actions = action_dispatcher
        self._image_check = image_check_service
        self._ai_image_detection = ai_image_detection_service
        self._evidence_storage = evidence_storage_service
        self._evidence_integrity = evidence_integrity_service or EvidenceIntegrityService()
    async def _resolve_category_reference(
        self,
        category_id: str | None,
        category: str | None,
        subcategory: str | None,
    ) -> tuple[str | None, str | None, str | None, dict[str, Any] | None, bool, bool]:
        """Resolve authoritative category metadata; returns `(cat_id, cat_name, subcat, doc, has_conflict, lookup_failed)`."""
        if self._reference_repo is None:
            return category_id, category, subcategory, None, False, False

        if category_id:
            try:
                cat_doc = await self._reference_repo.get_category_by_id(category_id)
            except Exception:
                return (
                    category_id,
                    category or "Pending Policy Verification",
                    subcategory,
                    None,
                    False,
                    True,
                )
            if cat_doc is None:
                raise InvalidReferenceError(
                    f"Category ID '{category_id}' does not exist in grievance_categories."
                )
            master_cat = str(cat_doc["category"])
            master_subcat = cat_doc.get("subcategory")
            has_conflict = bool(
                category and category.strip().lower() != master_cat.strip().lower()
            )
            return category_id, master_cat, master_subcat, cat_doc, has_conflict, False

        if category:
            try:
                matches, _ = await self._reference_repo.list_categories(
                    category=category, page=1, page_size=10
                )
            except Exception:
                return None, category, subcategory, None, False, True
            if len(matches) == 1:
                cat_doc = matches[0]
                return (
                    str(cat_doc["category_id"]),
                    str(cat_doc["category"]),
                    cat_doc.get("subcategory"),
                    cat_doc,
                    False,
                    False,
                )

        return category_id, category, subcategory, None, False, False

    async def _resolve_department_reference(
        self,
        department_id: str | None,
        assigned_department: str | None,
        *,
        cat_doc: dict[str, Any] | None = None,
    ) -> tuple[str | None, str | None, bool]:
        """Resolve authoritative department metadata; returns `(dept_id, dept_name, has_conflict)`."""
        has_conflict = False
        if self._reference_repo is None:
            return department_id, assigned_department, False

        supplied_dept: dict[str, Any] | None = None
        dept_lookup_failed = False
        if department_id:
            try:
                supplied_dept = await self._reference_repo.get_department_by_id(department_id)
            except Exception:
                supplied_dept = None
                dept_lookup_failed = True
            if supplied_dept is None and not dept_lookup_failed:
                raise InvalidReferenceError(
                    f"Department ID '{department_id}' does not exist in department_directory."
                )

        if cat_doc is not None:
            master_dept_id = str(cat_doc["responsible_department_id"])
            master_dept_name = str(cat_doc.get("responsible_department") or "")
            if department_id and department_id != master_dept_id:
                has_conflict = True
            try:
                dept_doc = (
                    supplied_dept
                    if (department_id == master_dept_id and supplied_dept is not None)
                    else await self._reference_repo.get_department_by_id(master_dept_id)
                )
            except Exception:
                dept_doc = None
            resolved_name = (
                str(dept_doc["department_name"])
                if dept_doc is not None and dept_doc.get("department_name")
                else master_dept_name
            )
            if (
                assigned_department
                and resolved_name
                and assigned_department.strip().lower() != resolved_name.strip().lower()
            ):
                has_conflict = True
            return master_dept_id, resolved_name or None, has_conflict

        if department_id:
            if supplied_dept is None:
                return department_id, assigned_department, dept_lookup_failed
            resolved_name = str(supplied_dept["department_name"])
            if (
                assigned_department
                and assigned_department.strip().lower() != resolved_name.strip().lower()
            ):
                has_conflict = True
            return department_id, resolved_name, has_conflict

        return department_id, assigned_department, False

    @staticmethod
    def _transient_attachment_from_prepared(prepared: PreparedEvidenceFile) -> GrievanceAttachment:
        raw_bytes = prepared.read_image_bytes()
        return GrievanceAttachment(
            id=prepared.evidence_id,
            filename=prepared.original_filename,
            mime_type=prepared.mime_type,  # type: ignore[arg-type]
            data_base64=base64.b64encode(raw_bytes).decode("ascii"),
            size_bytes=len(raw_bytes),
        )

    async def _prepare_and_upload_evidence(
        self,
        *,
        grievance_id: str,
        evidence_scope: str,
        attempt_number: int = 1,
        existing_attachments: list[GrievanceAttachment] | None = None,
        image_uploads: list[Any] | None = None,
        video_upload: Any | None = None,
        capture_sources: list[CaptureSource] | None = None,
    ) -> tuple[list[EvidenceMediaItem], list[GrievanceAttachment], list[str]]:
        """Validate, stream-upload images/video to Supabase, and return transient AI image attachments."""
        images = [u for u in (image_uploads or []) if u is not None and getattr(u, "filename", None) != ""]
        videos = [video_upload] if video_upload is not None and getattr(video_upload, "filename", None) != "" else []
        legacy_count = len(existing_attachments or [])

        if legacy_count + len(images) > MAX_IMAGES_PER_SUBMISSION:
            raise EvidenceValidationError(
                f"At most {MAX_IMAGES_PER_SUBMISSION} images are permitted.",
                status_code=400,
            )
        if len(videos) > MAX_VIDEOS_PER_SUBMISSION:
            raise EvidenceValidationError(
                f"At most {MAX_VIDEOS_PER_SUBMISSION} video is permitted.",
                status_code=400,
            )
        if not images and not videos:
            return [], [], []
        if self._evidence_storage is None or not self._evidence_storage.is_enabled:
            raise EvidenceStorageUnavailableError(
                "Private Supabase evidence storage is currently disabled or unconfigured."
            )

        seen_hashes: set[str] = set()
        for legacy in existing_attachments or []:
            try:
                raw_legacy = base64.b64decode(legacy.data_base64, validate=True)
                seen_hashes.add(hashlib.sha256(raw_legacy).hexdigest())
            except Exception:
                continue

        prepared_items: list[PreparedEvidenceFile] = []
        uploaded_paths: list[str] = []
        stored_items: list[EvidenceMediaItem] = []
        transient_images: list[GrievanceAttachment] = []
        integrity_reports: dict[str, dict[str, Any]] = {}

        try:
            for img_upload in images:
                prep = await self._evidence_storage.prepare_upload(
                    upload=img_upload,
                    grievance_id=grievance_id,
                    evidence_scope=evidence_scope,  # type: ignore[arg-type]
                    attempt_number=attempt_number,
                    seen_hashes=seen_hashes,
                )
                if prep.evidence_type != "image":
                    prep.close()
                    raise EvidenceValidationError("Image field received a non-image file.", status_code=415)
                prepared_items.append(prep)

            for vid_upload in videos:
                prep = await self._evidence_storage.prepare_upload(
                    upload=vid_upload,
                    grievance_id=grievance_id,
                    evidence_scope=evidence_scope,  # type: ignore[arg-type]
                    attempt_number=attempt_number,
                    seen_hashes=seen_hashes,
                )
                if prep.evidence_type != "video":
                    prep.close()
                    raise EvidenceValidationError("Video field received a non-video file.", status_code=415)
                prepared_items.append(prep)

            previous_phashes = await self._previous_evidence_phashes()
            for index, prep in enumerate(prepared_items):
                if prep.evidence_type != "image":
                    continue
                source = (
                    capture_sources[index]
                    if capture_sources is not None and index < len(capture_sources)
                    else "gallery_upload"
                )
                duplicate = await self._is_duplicate_evidence_sha256(prep.sha256)
                try:
                    report = self._evidence_integrity.inspect_image(
                        prep.read_image_bytes(),
                        filename=prep.original_filename,
                        sha256=prep.sha256,
                        capture_source=source,
                        previously_stored_phashes=previous_phashes,
                        is_duplicate=duplicate,
                    )
                except EvidenceImageError as exc:
                    status_code = 422 if self._evidence_integrity.strict_reject_stale else 400
                    raise EvidenceValidationError(str(exc), status_code=status_code) from exc
                integrity_reports[prep.evidence_id] = report
                if report.get("phash"):
                    previous_phashes.append(str(report["phash"]))

            for prep in prepared_items:
                if prep.evidence_type == "image":
                    if prep.size_bytes <= MAX_ATTACHMENT_BYTES:
                        transient_images.append(self._transient_attachment_from_prepared(prep))
                    else:
                        logger.info(
                            "Skipping transient AI image screening because the verified image "
                            "exceeds the legacy JSON attachment limit."
                        )
                media_item = await self._evidence_storage.upload_prepared(
                    prep,
                    integrity_report=integrity_reports.get(prep.evidence_id),
                )
                uploaded_paths.append(media_item.storage_path)
                stored_items.append(media_item)

            return stored_items, transient_images, uploaded_paths
        except Exception:
            if uploaded_paths:
                await self._evidence_storage.delete_objects(uploaded_paths)
            raise
        finally:
            for prep in prepared_items:
                prep.close()

    async def _previous_evidence_phashes(self) -> list[str]:
        """Load the bounded set of persisted perceptual hashes for duplicate checks."""
        collection = getattr(self._repository, "_collection", None)
        if collection is None:
            return []
        cursor = collection.find(
            {},
            {
                "complaint_evidence.integrity_report.phash": 1,
                "resolution_evidence.integrity_report.phash": 1,
            },
        )
        if hasattr(cursor, "limit"):
            cursor = cursor.limit(50_000)
        hashes: list[str] = []
        async for document in cursor:
            for field in ("complaint_evidence", "resolution_evidence"):
                evidence_items = document.get(field, [])
                if not isinstance(evidence_items, list):
                    continue
                for item in evidence_items:
                    if not isinstance(item, dict):
                        continue
                    report = item.get("integrity_report")
                    phash = report.get("phash") if isinstance(report, dict) else None
                    if isinstance(phash, str) and phash:
                        hashes.append(phash)
        return hashes

    async def _inspect_legacy_attachments(
        self,
        attachments: list[GrievanceAttachment],
    ) -> list[GrievanceAttachment]:
        """Stamp legacy JSON/base64 images so they cannot bypass integrity checks."""
        if not attachments:
            return []

        previous_phashes = await self._previous_evidence_phashes()
        inspected: list[GrievanceAttachment] = []
        for attachment in attachments:
            image_bytes = base64.b64decode(attachment.data_base64, validate=True)
            digest = hashlib.sha256(image_bytes).hexdigest()
            duplicate = await self._is_duplicate_evidence_sha256(digest)
            try:
                report = self._evidence_integrity.inspect_image(
                    image_bytes,
                    filename=attachment.filename,
                    sha256=digest,
                    previously_stored_phashes=previous_phashes,
                    is_duplicate=duplicate,
                )
            except EvidenceImageError as exc:
                status_code = 422 if self._evidence_integrity.strict_reject_stale else 400
                raise EvidenceValidationError(str(exc), status_code=status_code) from exc

            inspected.append(attachment.model_copy(update={"integrity_report": report}))
            if report.get("phash"):
                previous_phashes.append(str(report["phash"]))
        return inspected

    async def precheck_evidence(
        self,
        image_bytes: bytes,
        *,
        filename: str,
        capture_source: CaptureSource = "gallery_upload",
    ) -> dict[str, Any]:
        """Strictly verify a photo in memory with a read-only SHA-256 duplicate lookup."""
        uploaded_at = datetime.now(timezone.utc).isoformat()
        empty_checks = {
            "format_valid": False,
            "has_camera_make_model": False,
            "has_camera_settings": False,
            "has_capture_time": False,
            "within_age_limit": False,
            "no_editing_software": False,
            "not_duplicate": True,
        }
        if not image_bytes or len(image_bytes) > MAX_EVIDENCE_IMAGE_BYTES:
            return {
                "status": "rejected",
                "is_real_camera": False,
                "captured_at": None,
                "uploaded_at": uploaded_at,
                "camera_make": None,
                "camera_model": None,
                "is_duplicate": False,
                "checks": empty_checks,
                "reasons": ["Choose an image between 1 byte and 5 MB."],
            }

        digest = hashlib.sha256(image_bytes).hexdigest()
        duplicate = await self._is_duplicate_evidence_sha256(digest)
        try:
            report = self._evidence_integrity.inspect_image(
                image_bytes,
                filename=filename,
                sha256=digest,
                capture_source=capture_source,
                is_duplicate=duplicate,
                enforce_strict_policy=False,
            )
        except EvidenceImageError:
            reasons = ["This file could not be verified as a valid image."]
            if duplicate:
                reasons.append("This image has already been uploaded before.")
            return {
                "status": "rejected",
                "is_real_camera": False,
                "captured_at": None,
                "uploaded_at": uploaded_at,
                "camera_make": None,
                "camera_model": None,
                "is_duplicate": duplicate,
                "checks": {**empty_checks, "not_duplicate": not duplicate},
                "reasons": reasons,
            }

        return {
            "status": report["status"],
            "is_real_camera": report["is_real_camera"],
            "captured_at": report["captured_at"],
            "uploaded_at": report["uploaded_at"],
            "camera_make": report["camera_make"],
            "camera_model": report["camera_model"],
            "is_duplicate": report["is_duplicate"],
            "checks": report["checks"],
            "reasons": report["reasons"],
        }

    async def _is_duplicate_evidence_sha256(self, digest: str) -> bool:
        """Check persisted image hashes without fetching or writing image contents."""
        collection = getattr(self._repository, "_collection", None)
        if collection is None:
            return False
        duplicate_query = {
            "$or": [
                {"complaint_evidence.sha256": digest},
                {"complaint_evidence.integrity_report.sha256": digest},
                {"resolution_evidence.sha256": digest},
                {"resolution_evidence.integrity_report.sha256": digest},
                {"attachments.integrity_report.sha256": digest},
                {"resolution_attachments.integrity_report.sha256": digest},
            ]
        }
        return await collection.find_one(duplicate_query, {"_id": 1}) is not None

    async def _resolve_before_image_attachments(
        self,
        existing: dict[str, Any],
    ) -> list[Any]:
        """Collect before images from legacy Base64 or authorized Supabase retrieval (never videos)."""
        before_list: list[Any] = list(existing.get("attachments") or [])
        if len(before_list) >= 2:
            return before_list
        if self._evidence_storage is None or not self._evidence_storage.is_enabled:
            return before_list

        for ev in existing.get("complaint_evidence") or []:
            if len(before_list) >= 2:
                break
            if not isinstance(ev, dict) or ev.get("evidence_type") != "image":
                continue
            storage_path = ev.get("storage_path")
            mime_type = ev.get("mime_type")
            if not isinstance(storage_path, str) or mime_type not in {"image/jpeg", "image/png", "image/webp"}:
                continue
            try:
                raw_bytes = await self._evidence_storage.download_image_bytes(storage_path)
                if not raw_bytes:
                    continue
                before_list.append(
                    GrievanceAttachment(
                        id=str(ev.get("evidence_id") or "evd-before"),
                        filename=str(ev.get("original_filename") or "before.jpg")[:120],
                        mime_type=mime_type,
                        data_base64=base64.b64encode(raw_bytes).decode("ascii"),
                        size_bytes=len(raw_bytes),
                    )
                )
            except Exception as exc:
                logger.warning("Before-image retrieval skipped (%s).", type(exc).__name__)
        return before_list

    async def _image_event(
        self, gid: str, correlation: str | None, event: str, outcome: str,
    ) -> None:
        if self._audit:
            await self._audit.record_event(
                event_type=event, actor_type="AI_SYSTEM", entity_type="grievance",
                entity_id=gid, correlation_id=correlation, action_result=outcome,
                reasoning_summary="Advisory evidence check. Human verification required.",
            )

    async def _replay(self, key: str, digest: str) -> GrievanceResponse | None:
        prior = await self._repository.get_submission(key)
        if prior is None:
            return None
        if prior.get("submission_digest") != digest:
            raise SubmissionConflict("Idempotency key already used for another request.")
        result = _to_grievance_response(prior)
        if prior.get("follow_cluster_status") == "linked" and self._cluster:
            result.follow_cluster_status = "linked"
            result.linked_incident = await self._cluster.get_linked_incident_summary(prior["followed_cluster_id"])
        elif prior.get("follow_cluster_status") == "failed":
            result.follow_cluster_status = "failed"
            result.follow_cluster_message = "Your grievance was filed independently. Check tracking for current progress."
        result._replayed = True
        return result

    async def create_grievance(
        self,
        payload: GrievanceCreateRequest,
        *,
        submitted_by_user_id: str | None = None,
        submitter_name: str | None = None,
        idempotency_key: uuid.UUID | None = None,
        image_uploads: list[Any] | None = None,
        video_upload: Any | None = None,
        capture_sources: list[CaptureSource] | None = None,
    ) -> GrievanceResponse:
        """Create and persist a grievance with authoritative policy flags and routing status."""
        submission_key = None
        if payload.expected_owner is not None and payload.expected_owner != submitted_by_user_id:
            raise InvalidReferenceError("Session changed. Sign in to the original account.")
        if (idempotency_key is None and payload.follow_cluster_id and submitted_by_user_id
                and len(payload.follow_cluster_id) == REFERENCE_LENGTH):
            idempotency_key = uuid.uuid5(uuid.NAMESPACE_URL, "nearby/" + payload.follow_cluster_id)
        if idempotency_key is not None:
            scope = json.dumps([submitted_by_user_id, idempotency_key.hex])
            submission_key = "submission:" + hashlib.sha256(scope.encode()).hexdigest()
            parts = []
            for upload in [*(image_uploads or []), video_upload]:
                if upload is None:
                    continue
                content = hashlib.sha256()
                try:
                    while chunk := await upload.read(65536):
                        content.update(chunk)
                finally:
                    await upload.seek(0)
                parts.append([upload.filename, upload.content_type, content.hexdigest()])
            body = payload.model_dump(mode="json")
            if payload.issue_pin is None:
                body.pop("issue_pin")
            if not payload.file_independently:
                body.pop("file_independently")
            if not payload.identity_protected:
                body.pop("identity_protected")
            if not payload.policy_version and not payload.answers_json and not payload.expected_owner:
                for field in ("answers_json", "policy_version", "expected_owner"):
                    body.pop(field)
            canonical = json.dumps([body, parts], sort_keys=True)
            digest = hashlib.sha256(canonical.encode()).hexdigest()
            replay = await self._replay(submission_key, digest)
            if replay is not None:
                return replay

        from app.live_policy.store import PolicyStore
        from app.live_policy.engine import Case, evaluate
        from app.services.input_safety import directive
        denied = any(directive(t) for t in (payload.description, payload.title, payload.complaint_text))
        decision = None
        db = getattr(self._repository, "_database", None)
        if db is not None and payload.category_id:
            store = PolicyStore(db)
            snapshot = await store.active()
            if payload.policy_version and payload.policy_version != snapshot.version and not payload.follow_cluster_id:
                raise InvalidReferenceError("Policy changed. Review again.")
            if snapshot.version != "V1" or payload.policy_version:
                category = snapshot.categories.get(payload.category_id)
                if not category:
                    raise InvalidReferenceError("Unknown active category.")
                decision = evaluate(snapshot, Case(category_id=payload.category_id,
                    taluka=payload.location.taluka, submitted_on=datetime.now(timezone.utc).date(),
                    answers=payload.answers_json))
                if (payload.policy_version and payload.policy_version != snapshot.version
                        and (decision.missing_fields or decision.invalid_fields)):
                    raise InvalidReferenceError("Policy changed. Review again.")
                resolved_cat_id, resolved_cat = payload.category_id, category.category
                resolved_subcat, cat_doc = category.subcategory, category.model_dump()
                resolved_dept_id, resolved_dept_name = decision.department_id, decision.department_name
                cat_conflict = dept_conflict = category_lookup_failed = False
        if db is not None and not payload.category_id:
            if (await PolicyStore(db).active()).version != "V1":
                raise InvalidReferenceError("Confirm a category under the current policy.")
        if decision is None:
            (
                resolved_cat_id,
                resolved_cat,
                resolved_subcat,
                cat_doc,
                cat_conflict,
                category_lookup_failed,
            ) = await self._resolve_category_reference(
                payload.category_id, payload.category, payload.subcategory
            )
            if not resolved_cat:
                raise InvalidReferenceError("A valid 'category' or 'category_id' is required.")

            resolved_dept_id, resolved_dept_name, dept_conflict = (
                await self._resolve_department_reference(
                    payload.department_id,
                    payload.assigned_department,
                    cat_doc=cat_doc,
                )
            )
        has_metadata_conflict = cat_conflict or dept_conflict

        complaint_text_for_hash = payload.complaint_text or payload.description
        token_claims: AnalysisTokenClaims | None = None
        if payload.analysis_token:
            token_claims = verify_analysis_token(
                payload.analysis_token,
                complaint_text=complaint_text_for_hash,
                category_id=resolved_cat_id,
            )

        # Authoritative policy enforcement: master records and signed analysis override client flags.
        if cat_doc is None or category_lookup_failed:
            is_sensitive = bool(token_claims.is_sensitive) if token_claims else False
            identity_hiding_required = (
                bool(token_claims.identity_hiding_required) if token_claims else False
            )
            auto_resolution_allowed = False
            requires_human_review = True
            initial_status: GrievanceStatus = (
                "escalated"
                if (is_sensitive and token_claims and token_claims.recommended_status == "escalated")
                else "in_review"
            )
            routing_decision = (
                "sensitive_human_review" if is_sensitive else "mandatory_human_review"
            )
        else:
            raw_sensitive = cat_doc.get("sensitive")
            uncertain_sensitivity = raw_sensitive is None or cat_doc.get("identity_hiding") is None
            is_sensitive = bool(raw_sensitive or (token_claims and token_claims.is_sensitive))
            identity_hiding_required = bool(
                cat_doc.get("identity_hiding") or (token_claims and token_claims.identity_hiding_required)
            )
            master_auto_res = bool(cat_doc.get("auto_resolution_allowed", False))
            default_priority = str(cat_doc.get("default_priority", "MEDIUM")).upper()

            token_forces_review = bool(
                token_claims
                and (
                    token_claims.requires_human_review
                    or token_claims.is_sensitive
                    or token_claims.identity_hiding_required
                )
            )
            if (
                is_sensitive
                or uncertain_sensitivity
                or identity_hiding_required
                or not master_auto_res
                or has_metadata_conflict
                or token_forces_review
            ):
                requires_human_review = True
                auto_resolution_allowed = False
                if is_sensitive or uncertain_sensitivity or (
                    token_claims and token_claims.routing_decision == "sensitive_human_review"
                ):
                    routing_decision = "sensitive_human_review"
                    initial_status = (
                        "escalated"
                        if (
                            default_priority == "CRITICAL"
                            or (token_claims and token_claims.recommended_status == "escalated")
                        )
                        else "in_review"
                    )
                else:
                    routing_decision = "mandatory_human_review"
                    initial_status = "in_review"
            else:
                requires_human_review = False
                auto_resolution_allowed = master_auto_res
                if token_claims is not None:
                    if token_claims.routing_decision == "clarification_needed":
                        initial_status = "submitted"
                        routing_decision = "clarification_needed"
                    else:
                        initial_status = "triaged"
                        routing_decision = "standard_department_routing"
                else:
                    initial_status = "submitted"
                    routing_decision = "standard_submission"

        now = datetime.now(timezone.utc)
        if payload.identity_protected or is_sensitive or identity_hiding_required or (decision and decision.identity_hiding):
            identity_hiding_required = requires_human_review = True
            auto_resolution_allowed = False
            if initial_status in ("submitted", "triaged") and payload.identity_protected:
                initial_status, routing_decision = "in_review", "mandatory_human_review"

            def clean(value):
                return redact(value, submitted_by_user_id, submitter_name)

            payload = payload.model_copy(update={
                "title": clean(payload.title), "description": clean(payload.description),
                "location": payload.location.model_copy(update={
                    key: clean(value) for key, value in payload.location.model_dump().items()
                }),
                "attachments": [a.model_copy(update={"filename": "evidence", "id": f"attachment-{n}"})
                                for n, a in enumerate(payload.attachments)],
                "trace_id": None, "ai_provenance": None,
            })
            complaint_text_for_hash = clean(complaint_text_for_hash)
        if denied:
            payload = payload.model_copy(update={"trace_id": None, "ai_provenance": None})
        if decision and decision.require_review:
            requires_human_review, auto_resolution_allowed = True, False
            initial_status = "in_review" if initial_status != "escalated" else initial_status
        grievance_id = await self._repository.generate_unique_grievance_id()
        priority_eval = PriorityScoringService().evaluate(
            severity=payload.severity,
            urgency=payload.urgency,
            affected_population=payload.affected_population,
            now=now,
        )

        payload = payload.model_copy(
            update={"attachments": await self._inspect_legacy_attachments(payload.attachments)}
        )
        uploaded_evidence_items, transient_ai_images, uploaded_paths = (
            await self._prepare_and_upload_evidence(
                grievance_id=grievance_id,
                evidence_scope="complaint",
                existing_attachments=payload.attachments,
                image_uploads=image_uploads,
                video_upload=video_upload,
                capture_sources=capture_sources,
            )
        )
        integrity_reports = [
            item.integrity_report
            for item in uploaded_evidence_items
            if item.integrity_report is not None
        ]
        integrity_reports.extend(
            attachment.integrity_report
            for attachment in payload.attachments
            if attachment.integrity_report is not None
        )
        if any(
            report.get("trust_level") in {"suspicious", "low"}
            for report in integrity_reports
        ):
            requires_human_review = True
            auto_resolution_allowed = False
            if initial_status != "escalated":
                initial_status = "in_review"

        ai_image_inputs = [*payload.attachments, *transient_ai_images]
        image_outcomes: list[str] = []
        complaint_image_detection: dict[str, AIImageDetectionResult] = {}

        if (
            self._ai_image_detection is not None
            and not is_sensitive
            and not identity_hiding_required
            and not requires_human_review
        ):
            max_images = self._ai_image_detection.max_images_per_request
            for attachment in ai_image_inputs[:max_images]:
                try:
                    raw_bytes = base64.b64decode(attachment.data_base64, validate=True)
                    image_hash = hashlib.sha256(raw_bytes).hexdigest()
                    result = await self._ai_image_detection.evaluate(
                        attachment=attachment,
                        previous_result=complaint_image_detection.get(image_hash),
                    )

                    image_outcomes.append(result.status)
                    if result.image_hash:
                        complaint_image_detection[
                            result.image_hash
                        ] = result

                except Exception as exc:
                    image_outcomes.append("failed")
                    logger.warning(
                        "Complaint image screening skipped (%s).",
                        type(exc).__name__,
                    )


        document = GrievanceDocument(
            grievance_id=grievance_id,
            title=payload.title,
            description=payload.description,
            complaint_text=complaint_text_for_hash,
            attachments=payload.attachments,
            complaint_evidence=([item.model_copy(update={"original_filename": "evidence"})
                                 for item in uploaded_evidence_items] if identity_hiding_required else uploaded_evidence_items),
            complaint_image_detection=complaint_image_detection,
            language=payload.language,
            category_id=resolved_cat_id,
            category=resolved_cat,
            subcategory=resolved_subcat,
            department_id=resolved_dept_id,
            assigned_department=resolved_dept_name,
            location=payload.location.model_dump(),
            broad_location_taluka=payload.location.taluka,
            broad_location_locality=payload.location.village_or_city,
            urgency=payload.urgency,
            severity=payload.severity,
            priority=payload.priority,
            affected_population=payload.affected_population,
            priority_score=priority_eval.priority_score,
            priority_band=priority_eval.priority_band,
            priority_explanation=priority_eval.model_dump(mode="json"),
            status=initial_status,
            requires_human_review=requires_human_review,
            routing_decision=routing_decision,
            is_sensitive=is_sensitive,
            identity_protected=identity_hiding_required,
            identity_protection_enabled_at=now if identity_hiding_required else None,
            identity_protection_policy_version=VERSION if identity_hiding_required else None,
            identity_hiding_required=identity_hiding_required,
            auto_resolution_allowed=auto_resolution_allowed,
            submission_date=now,
            created_at=now,
            updated_at=now,
        )

        correlation_id = f"CORR-{uuid.uuid4().hex[:12].upper()}"
        doc_payload = document.model_dump()
        doc_payload["correlation_id"] = correlation_id
        if (not cat_doc or category_lookup_failed or cat_doc.get("sensitive") is None
                or cat_doc.get("identity_hiding") is None):
            doc_payload["privacy_uncertain"] = True
        if (payload.issue_pin and not is_sensitive and not identity_hiding_required
                and not doc_payload.get("privacy_uncertain") and not denied):
            # Keep precise sites separate from location, which is also used in public views.
            doc_payload["issue_pin"] = payload.issue_pin.model_dump()
        if payload.file_independently or payload.follow_cluster_id:
            # Keep pending and failed links out of automatic clustering.
            doc_payload["file_independently"] = True
        if payload.follow_cluster_id:
            doc_payload["follow_cluster_status"] = "failed"
        if token_claims and token_claims.analysis_id:
            doc_payload["analysis_id"] = token_claims.analysis_id
        if token_claims and token_claims.high_confidence and not denied:
            doc_payload["trusted_intake_confidence"] = "high"
        if payload.trace_id and not denied:
            doc_payload["langfuse_trace_id"] = payload.trace_id
        if not denied and payload.ai_provenance:
            doc_payload["ai_provenance"] = payload.ai_provenance
        if submitted_by_user_id:
            doc_payload["submitted_by_user_id"] = submitted_by_user_id
        if submission_key:
            # Mongo's mandatory unique _id index arbitrates concurrent inserts.
            doc_payload.update(_id=submission_key, submission_digest=digest)
        try:
            if decision:
                if (await store.active()).version != snapshot.version:
                    raise InvalidReferenceError("Policy changed. Review again.")
                doc_payload.update(answers_json=payload.answers_json, policy_version=snapshot.version,
                    live_policy_decision=decision.model_dump(mode="json", exclude={"questions"}),
                    sla_days=decision.sla_days, due_at=now + timedelta(days=decision.sla_days))
            if denied:
                doc_payload["untrusted_action_denied"] = True
            persisted = await self._repository.create(doc_payload)
        except Exception as exc:
            if uploaded_paths and self._evidence_storage is not None:
                await self._evidence_storage.delete_objects(uploaded_paths)
            if submission_key and isinstance(exc, DuplicateGrievanceIdError):
                replay = await self._replay(submission_key, digest)
                if replay is not None:
                    return replay
            raise

        if denied and self._audit:
            await self._audit.record_event(event_type="UNAUTHORIZED_ACTION_DENIED", actor_type="AI_SYSTEM",
                entity_type="grievance", entity_id=grievance_id, policy_rule_id="INPUT_DATA_ONLY",
                reasoning_summary="Report retained. Text cannot authorize a privileged action.",
                metadata={"outcome": "denied", "version": payload.policy_version or "V1"})

        if self._audit is not None:
            await self._audit.record_event(
                event_type="GRIEVANCE_SUBMITTED",
                actor_type="citizen",
                actor_id=submitted_by_user_id,
                entity_type="grievance",
                entity_id=grievance_id,
                correlation_id=correlation_id,
                trace_id=payload.trace_id,
                new_state=initial_status,
                metadata={
                    "category_id": resolved_cat_id,
                    "department_id": resolved_dept_id,
                    "language": payload.language,
                    "status": initial_status,
                    "is_sensitive": is_sensitive,
                    "priority_score": priority_eval.priority_score,
                    "priority_band": priority_eval.priority_band,
                },
            )
            for outcome in image_outcomes:
                await self._image_event(grievance_id, correlation_id, "COMPLAINT_IMAGE_CHECK", outcome)
            ai_prov = payload.ai_provenance if not denied and isinstance(payload.ai_provenance, dict) else {}
            # Old clients supply unsigned hints. Keep their API contract but distinguish
            # them from intake events linked via the signed analysis token.
            if is_sensitive or identity_hiding_required:
                ai_prov = {}
            if ai_prov.get("intake_executed") and not token_claims:
                await self._audit.record_event(
                    event_type="CATEGORY_CLASSIFIED",
                    actor_type="AI_SYSTEM",
                    entity_type="grievance",
                    entity_id=grievance_id,
                    correlation_id=correlation_id,
                    trace_id=payload.trace_id,
                    model_provider=ai_prov.get("model_provider"),
                    model_name=ai_prov.get("model_name"),
                    confidence=ai_prov.get("confidence"),
                    action_result="client_reported",
                    reasoning_summary="Unverified classification reported by the submitting client.",
                    new_state=resolved_cat_id,
                    metadata={
                        "category": resolved_cat,
                        "detected_language": ai_prov.get("detected_language") or payload.language,
                    },
                )
            rag_prov = ai_prov.get("rag") if isinstance(ai_prov.get("rag"), dict) else None
            if rag_prov and rag_prov.get("executed") and not token_claims:
                await self._audit.record_event(
                    event_type="RAG_PRECEDENTS_RETRIEVED",
                    actor_type="AI_SYSTEM",
                    entity_type="grievance",
                    entity_id=grievance_id,
                    correlation_id=correlation_id,
                    trace_id=payload.trace_id,
                    reasoning_summary="Unverified retrieval reported by the submitting client.",
                    action_result="client_reported",
                )
            if is_sensitive:
                policy_rule = "RULE_1_SENSITIVE_GRIEVANCE"
            elif identity_hiding_required:
                policy_rule = "RULE_2_IDENTITY_PROTECTION"
            elif has_metadata_conflict:
                policy_rule = "RULE_7_CONFLICTING_METADATA"
            else:
                policy_rule = "RULE_9_HUMAN_OVERSIGHT" if requires_human_review else "STANDARD_ROUTING"
            await self._audit.record_event(
                event_type="POLICY_EVALUATED",
                actor_type="AI_SYSTEM",
                entity_type="grievance",
                entity_id=grievance_id,
                correlation_id=correlation_id,
                trace_id=payload.trace_id,
                policy_rule_id=policy_rule,
                policy_rule_version="policy-v1",
                action_result=routing_decision,
                reasoning_summary=f"Deterministic policy evaluated routing_decision={routing_decision}, priority={priority_eval.priority_score}/125.",
                new_state=initial_status,
                metadata={
                    "routing_decision": routing_decision,
                    "requires_human_review": requires_human_review,
                    "is_sensitive": is_sensitive,
                    "priority_score": priority_eval.priority_score,
                },
            )
            if resolved_dept_id or resolved_dept_name:
                await self._audit.record_event(
                    event_type="DEPARTMENT_ROUTING_PERFORMED",
                    actor_type="AI_SYSTEM",
                    entity_type="grievance",
                    entity_id=grievance_id,
                    correlation_id=correlation_id,
                    trace_id=payload.trace_id,
                    policy_rule_id=policy_rule,
                    new_state=resolved_dept_id or resolved_dept_name,
                    action_result="assigned",
                    reasoning_summary="Selected department from validated routing metadata.",
                    metadata={
                        "department_id": resolved_dept_id,
                        "assigned_department": resolved_dept_name,
                        "routing_decision": routing_decision,
                    },
                )

        if self._sla is not None:
            try:
                await self._sla.sync_grievance_prediction_and_alerts(persisted, now=now)
                refreshed_doc = await self._repository.get_by_grievance_id(grievance_id)
                if refreshed_doc is not None:
                    persisted = refreshed_doc
            except Exception as exc:
                if self._audit:
                    await self._audit.record_event(
                        event_type="SLA_SYNC_FAILED", actor_type="AI_SYSTEM",
                        entity_type="grievance", entity_id=grievance_id, correlation_id=correlation_id,
                        action_result="failed", reasoning_summary="Initial prediction sync failed.",
                    )
                logger.debug("Initial predictive SLA sync skipped (%s).", type(exc).__name__)

        linked_incident = None
        follow_cluster_status: str | None = None
        follow_cluster_message: str | None = None

        if payload.follow_cluster_id:
            if self._cluster is None or payload.file_independently or not submitted_by_user_id:
                follow_cluster_status = "failed"
                follow_cluster_message = (
                    "Your grievance was filed independently with its own tracking ID, "
                    "but nearby incident linking is currently unavailable."
                )
            else:
                try:
                    link_result = await self._cluster.link_following_grievance(
                        cluster_id=payload.follow_cluster_id,
                        grievance_doc=persisted,
                        category_doc=cat_doc,
                    )
                    if link_result.linked and link_result.cluster_id:
                        persisted["followed_cluster_id"] = link_result.cluster_id
                        follow_cluster_status = "linked"
                        follow_cluster_message = (
                            "Your grievance was filed with an independent tracking ID and linked to the nearby incident."
                        )
                        linked_incident = link_result.summary
                    else:
                        follow_cluster_status = "failed"
                        reason_text = link_result.reason or "The selected incident is no longer eligible."
                        follow_cluster_message = (
                            f"Your grievance was filed independently with its own tracking ID, "
                            f"but could not be linked to the nearby incident: {reason_text}"
                        )
                        if self._audit is not None:
                            await self._audit.record_event(
                                event_type="FOLLOW_INCIDENT_SKIPPED",
                                actor_type="AI_SYSTEM",
                                action_result="skipped",
                                reasoning_summary="Incident revalidation declined linking.",
                                entity_type="grievance",
                                entity_id=grievance_id,
                                correlation_id=correlation_id,
                                metadata={
                                    "reason": reason_text,
                                },
                            )
                except Exception as exc:
                    logger.warning("Following incident link failed (%s).", type(exc).__name__)
                    follow_cluster_status = "failed"
                    follow_cluster_message = (
                        "Your grievance was filed independently with its own tracking ID, "
                        "but linking to the selected nearby incident failed."
                    )

        if self._actions is not None:
            try:
                await self._actions.dispatch(
                    event_type="GRIEVANCE_SUBMITTED",
                    grievance_id=grievance_id,
                    actor_type="citizen",
                    actor_id=submitted_by_user_id,
                    correlation_id=correlation_id,
                    trace_id=payload.trace_id,
                    payload={"status": initial_status, "category_id": resolved_cat_id},
                )
                if follow_cluster_status != "linked" and (resolved_dept_id or resolved_dept_name):
                    await self._actions.dispatch(
                        event_type="DEPARTMENT_ASSIGNED",
                        grievance_id=grievance_id,
                        actor_type="AI_SYSTEM",
                        correlation_id=correlation_id,
                        trace_id=payload.trace_id,
                        policy_rule_id="RULE_DEPARTMENT_ROUTING",
                        reasoning_summary=f"Routed to {resolved_dept_name or resolved_dept_id} via {routing_decision}.",
                        payload={
                            "department_id": resolved_dept_id,
                            "assigned_department": resolved_dept_name,
                            "status": initial_status,
                        },
                    )
            except Exception as exc:
                logger.debug("Action dispatch skipped (%s).", type(exc).__name__)

        if self._audit:
            await self._audit.record_event(
                event_type="DUPLICATE_CHECK", actor_type="AI_SYSTEM", entity_type="grievance",
                entity_id=grievance_id, correlation_id=correlation_id,
                action_result=follow_cluster_status or "independent",
                reasoning_summary="Citizen submission retained independent tracking.")

        if self._notifications is not None:
            try:
                await self._notifications.notify_grievance_submitted(persisted)
                if follow_cluster_status == "linked" and linked_incident is not None:
                    await self._notifications.notify_lifecycle_event(
                        event_type="INCIDENT_LINKED",
                        grievance_doc=persisted,
                        title="Linked to Nearby Incident",
                        message=(
                            f"Grievance {grievance_id} is linked to nearby {linked_incident.category} "
                            f"incident ({linked_incident.cluster_id}) while retaining independent tracking."
                        ),
                    )
                if resolved_dept_id or resolved_dept_name:
                    await self._notifications.notify_department_assigned(persisted)
            except Exception as exc:
                logger.warning("Submission notification skipped (%s).", type(exc).__name__)

        response = _to_grievance_response(persisted)
        updates_for_response: dict[str, Any] = {}
        if follow_cluster_status is not None:
            updates_for_response["follow_cluster_status"] = follow_cluster_status
            updates_for_response["follow_cluster_message"] = follow_cluster_message
        if linked_incident is not None:
            updates_for_response["linked_incident"] = linked_incident
        if updates_for_response:
            response = response.model_copy(update=updates_for_response)
        return response

    async def get_grievance(self, grievance_id: str, *, viewer: UserPublicResponse | None = None) -> GrievanceResponse:
        """Retrieve a single grievance by grievance_id or raise GrievanceNotFoundError."""
        doc = await self._repository.get_by_grievance_id(grievance_id)
        if doc is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        response = _to_grievance_response(doc)
        if viewer and viewer.role == "citizen" and viewer.user_id == doc.get("submitted_by_user_id"):
            response.submitted_by_user_id = viewer.user_id
        followed_cid = doc.get("followed_cluster_id")
        if followed_cid and self._cluster is not None:
            try:
                linked_summary = await self._cluster.get_linked_incident_summary(str(followed_cid))
                if linked_summary is not None:
                    response = response.model_copy(update={"linked_incident": linked_summary})
            except Exception:
                pass
        return response

    async def list_grievances(
        self,
        *,
        search: str | None = None,
        status: str | None = None,
        category_id: str | None = None,
        category: str | None = None,
        department_id: str | None = None,
        department: str | None = None,
        priority: str | None = None,
        language: str | None = None,
        taluka: str | None = None,
        sla_risk: str | None = None,
        sort_by: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> GrievanceListResponse:
        """Return paginated grievances and metadata."""
        docs, total = await self._repository.list_grievances(
            search=search,
            status=status,
            category_id=category_id,
            category=category,
            department_id=department_id,
            department=department,
            priority=priority,
            language=language,
            taluka=taluka,
            sla_risk=sla_risk,
            sort_by=sort_by,
            date_from=date_from,
            date_to=date_to,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return GrievanceListResponse(
            items=[_to_grievance_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def update_grievance(
        self,
        grievance_id: str,
        payload: GrievanceUpdateRequest,
    ) -> GrievanceResponse:
        """Apply validated partial updates to an existing grievance."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        updates = payload.model_dump(exclude_unset=True)
        if set(updates) & {"category_id", "description", "complaint_text", "title", "location"}:
            updates["trusted_intake_confidence"] = None
        if existing.get("live_policy_decision"):
            from app.live_policy.store import PolicyStore
            from app.live_policy.gates import evaluate_record, PolicyError
            current = await PolicyStore(self._repository._database).active()
            if existing["status"] in {"resolved", "closed"}:
                raise InvalidReferenceError("Completed history is immutable.")
            if "answers_json" in updates:
                updates["answers_json"] = {**existing.get("answers_json", {}), **updates["answers_json"]}
            merged = {**existing, **updates}
            try:
                decision = evaluate_record(current, merged)
            except PolicyError as exc:
                raise InvalidReferenceError("Review category and location.") from exc
            category = current.categories[merged["category_id"]]
            updates.update(category=category.category, subcategory=category.subcategory,
                department_id=decision.department_id, assigned_department=decision.department_name,
                is_sensitive=bool(existing.get("is_sensitive") or category.sensitive),
                identity_hiding_required=decision.identity_hiding,
                requires_human_review=decision.require_review, auto_resolution_allowed=decision.automatic_resolution_eligible,
                policy_version=current.version, sla_days=decision.sla_days,
                due_at=existing["submission_date"] + timedelta(days=decision.sla_days),
                live_policy_decision=decision.model_dump(mode="json", exclude={"questions"}))
        else:
            cat_doc = None
            if "category_id" in updates or "category" in updates or "subcategory" in updates:
                (
                    cat_id,
                    cat_name,
                    subcat,
                    cat_doc,
                    _cat_conflict,
                    _lookup_failed,
                ) = await self._resolve_category_reference(
                    updates.get("category_id"),
                    updates.get("category"),
                    updates.get("subcategory"),
                )
                # Never downgrade protections when a human recategorizes a ticket.
                if cat_doc and cat_doc.get("sensitive"):
                    updates["is_sensitive"] = True
                if cat_doc and cat_doc.get("identity_hiding"):
                    updates["identity_hiding_required"] = True
                if (not cat_doc or cat_doc.get("sensitive") is not False
                        or cat_doc.get("identity_hiding") is not False
                        or cat_doc.get("auto_resolution_allowed") is not True or _cat_conflict):
                    updates.update(requires_human_review=True, auto_resolution_allowed=False)
                if "category_id" in updates:
                    updates["category_id"] = cat_id
                    if cat_name:
                        updates["category"] = cat_name
                    if subcat is not None:
                        updates["subcategory"] = subcat

            if "department_id" in updates or "assigned_department" in updates:
                dept_id, dept_name, _dept_conflict = await self._resolve_department_reference(
                    updates.get("department_id"),
                    updates.get("assigned_department"),
                    cat_doc=cat_doc,
                )
                if "department_id" in updates:
                    updates["department_id"] = dept_id
                    if dept_name:
                        updates["assigned_department"] = dept_name

        if "location" in updates and updates["location"] is not None:
            loc = updates["location"]
            if loc != existing.get("location") and existing.get("issue_pin"):
                updates["issue_pin"] = None
            updates["broad_location_taluka"] = loc["taluka"]
            updates["broad_location_locality"] = loc["village_or_city"]

        if "description" in updates and "complaint_text" not in updates:
            updates["complaint_text"] = updates["description"]

        if any(k in updates for k in ("severity", "urgency", "affected_population")):
            merged_for_priority = {**existing, **updates}
            priority_eval = PriorityScoringService().evaluate_document(merged_for_priority)
            updates["priority_score"] = priority_eval.priority_score
            updates["priority_band"] = priority_eval.priority_band
            updates["priority_explanation"] = priority_eval.model_dump(mode="json")

        updates["updated_at"] = datetime.now(timezone.utc)
        if protected(existing) or protected(updates):
            updates.update(identity_protected=True, identity_hiding_required=True,
                           requires_human_review=True, auto_resolution_allowed=False)
            if not existing.get("identity_protection_enabled_at"):
                updates.update(identity_protection_enabled_at=updates["updated_at"],
                               identity_protection_policy_version=VERSION)

        if existing.get("live_policy_decision"):
            updated = await self._repository.update_policy_fields(existing, updates)
            if updated is None:
                raise InvalidReferenceError("Policy or case changed. Refresh before editing.")
        else:
            updated = await self._repository.update_fields(grievance_id, updates)
        if updated is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        if self._sla is not None and any(
            k in updates
            for k in (
                "category_id",
                "location",
                "department_id",
                "severity",
                "urgency",
                "affected_population",
            )
        ):
            try:
                await self._sla.sync_grievance_prediction_and_alerts(updated)
                refreshed = await self._repository.get_by_grievance_id(grievance_id)
                if refreshed is not None:
                    updated = refreshed
            except Exception as exc:
                logger.debug("Predictive SLA re-evaluation skipped (%s).", type(exc).__name__)

        if self._audit is not None:
            await self._audit.record_event(
                event_type="GRIEVANCE_UPDATED",
                actor_type="officer",
                entity_type="grievance",
                entity_id=grievance_id,
                metadata={"updated_fields": [k for k in updates.keys() if k != "updated_at"]},
            )
        if self._notifications is not None and (
            "department_id" in updates or "assigned_department" in updates
        ):
            try:
                await self._notifications.notify_department_assigned(updated)
            except Exception as exc:
                logger.warning("Department assignment notification skipped (%s).", type(exc).__name__)
        return _to_grievance_response(updated)

    async def update_grievance_status(
        self,
        grievance_id: str,
        payload: GrievanceStatusUpdateRequest,
        *, actor: UserPublicResponse | None = None,
    ) -> GrievanceResponse:
        """Perform a controlled status transition with strict transition validation."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        current_status = existing["status"]
        target_status = payload.status
        allowed_targets = ALLOWED_STATUS_TRANSITIONS.get(current_status, frozenset())

        if target_status not in allowed_targets:
            raise InvalidStatusTransitionError(
                f"Cannot transition grievance '{grievance_id}' from '{current_status}' to '{target_status}'."
            )

        updated = await self._repository.update_fields(
            grievance_id,
            {
                "status": target_status,
                "updated_at": datetime.now(timezone.utc),
            },
            actor=actor,
        )
        if updated is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        if self._audit is not None:
            await self._audit.record_event(
                event_type="GRIEVANCE_STATUS_CHANGED",
                actor_type="officer" if actor else "system",
                actor_id=actor.user_id if actor else None,
                action_result="updated",
                correlation_id=existing.get("correlation_id"),
                reasoning_summary="Validated status transition.",
                entity_type="grievance",
                entity_id=grievance_id,
                metadata={
                    "from_status": current_status,
                    "to_status": target_status,
                },
            )
        if self._sla is not None:
            try:
                await self._sla.sync_grievance_prediction_and_alerts(updated)
            except Exception as exc:
                logger.debug("Predictive SLA status re-evaluation skipped (%s).", type(exc).__name__)
        if self._notifications is not None:
            try:
                if target_status == "escalated":
                    await self._notifications.notify_grievance_escalated(updated)
                elif target_status == "resolved":
                    await self._notifications.notify_lifecycle_event(
                        event_type="RESOLUTION_PROPOSED",
                        grievance_doc=updated,
                        title="Resolution Proposed",
                        message=f"Grievance {grievance_id} has been marked as resolved.",
                    )
                elif current_status == "resolved" and target_status == "in_review":
                    await self._notifications.notify_lifecycle_event(
                        event_type="GRIEVANCE_REOPENED",
                        grievance_doc=updated,
                        title="Grievance Reopened",
                        message=f"Grievance {grievance_id} has been reopened for review.",
                    )
            except Exception as exc:
                logger.warning("Status transition notification skipped (%s).", type(exc).__name__)
        return _to_grievance_response(updated)

    async def propose_resolution(
        self,
        grievance_id: str,
        payload: ProposeResolutionRequest,
        *,
        actor: UserPublicResponse,
        image_uploads: list[Any] | None = None,
        video_upload: Any | None = None,
        capture_sources: list[CaptureSource] | None = None,
    ) -> GrievanceResponse:
        """Officer/department proposes a resolution and moves grievance to pending_citizen_confirmation."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        current_status = existing["status"]
        if (actor.role != "admin" and actor.department_id
                and actor.department_id != existing.get("department_id")):
            raise ReviewRequiredError("Actor outside grievance scope.")
        allowed_from = ("triaged", "in_review", "escalated", "reopened")
        if current_status not in allowed_from:
            raise InvalidStatusTransitionError(
                f"Cannot propose resolution when grievance '{grievance_id}' is in status '{current_status}'."
            )

        now = datetime.now(timezone.utc)
        history = list(existing.get("resolution_history") or [])
        attempt_number = len(history) + 1
        inspected_attachments = await self._inspect_legacy_attachments(payload.attachments)
        payload = payload.model_copy(update={"attachments": inspected_attachments})
        attachments_dump = [att.model_dump() for att in payload.attachments]

        # Apply privacy before any image provider or private before-photo read.
        image_allowed = (existing.get("is_sensitive") is False
                         and existing.get("identity_hiding_required") is False)
        db = getattr(self._repository, "_database", None)
        if image_allowed and db is not None:
            from app.live_policy.gates import PolicyError, evaluate_record
            from app.live_policy.store import PolicyStore
            try:
                active = evaluate_record(await PolicyStore(db).active(), existing)
                image_allowed = image_allowed and not active.identity_hiding and active.evidence_mode != "officer_note"
            except PolicyError:
                image_allowed = False

        uploaded_evidence_items, transient_after_images, uploaded_paths = (
            await self._prepare_and_upload_evidence(
                grievance_id=grievance_id,
                evidence_scope="resolution",
                attempt_number=attempt_number,
                existing_attachments=payload.attachments,
                image_uploads=image_uploads,
                video_upload=video_upload,
                capture_sources=capture_sources,
            )
        )
        evidence_dump = [item.model_dump() for item in uploaded_evidence_items]
        ai_after_inputs = [*payload.attachments, *transient_after_images]

        try:
            resolution_image_detection: dict[str, Any] = {}

            if (
                self._ai_image_detection is not None
                and image_allowed
                and existing.get("requires_human_review") is False
            ):
                cached_results: dict[str, Any] = {}
                for prev_attempt in history:
                    if isinstance(prev_attempt, dict) and isinstance(
                        prev_attempt.get("ai_image_detection"), dict
                    ):
                        cached_results.update(prev_attempt["ai_image_detection"])
                if isinstance(existing.get("complaint_image_detection"), dict):
                    cached_results.update(existing["complaint_image_detection"])
                if isinstance(existing.get("resolution_image_detection"), dict):
                    cached_results.update(existing["resolution_image_detection"])

                max_images = self._ai_image_detection.max_images_per_request
                for attachment in ai_after_inputs[:max_images]:
                    try:
                        image_hash = hashlib.sha256(
                            base64.b64decode(
                                attachment.data_base64,
                                validate=True,
                            )
                        ).hexdigest()

                        result = await self._ai_image_detection.evaluate(
                            attachment=attachment,
                            previous_result=(
                                resolution_image_detection.get(image_hash)
                                or cached_results.get(image_hash)
                            ),
                        )

                        await self._image_event(grievance_id, existing.get("correlation_id"),
                                                "RESOLUTION_IMAGE_CHECK", result.status)
                        if result.image_hash:
                            resolution_image_detection[
                                result.image_hash
                            ] = result.model_dump(mode="json")

                    except Exception as exc:
                        await self._image_event(grievance_id, existing.get("correlation_id"),
                                                "RESOLUTION_IMAGE_CHECK", "failed")
                        logger.warning(
                            "Resolution image screening skipped (%s).",
                            type(exc).__name__,
                        )

            image_check_dump: dict[str, Any] | None = None
            if image_allowed and self._image_check is not None:
                candidate_checks: list[Any] = []
                if existing.get("resolution_image_check") is not None:
                    candidate_checks.append(existing.get("resolution_image_check"))
                for prev_attempt in reversed(history):
                    if isinstance(prev_attempt, dict) and prev_attempt.get("image_check") is not None:
                        candidate_checks.append(prev_attempt.get("image_check"))

                before_images = await self._resolve_before_image_attachments(existing)
                image_check_result = await self._image_check.evaluate(
                    before_attachments=before_images,
                    after_attachments=ai_after_inputs,
                    category=existing.get("category"),
                    title=existing.get("title"),
                    previous_results=candidate_checks,
                )
                image_check_dump = image_check_result.model_dump(mode="json")
                await self._image_event(grievance_id, existing.get("correlation_id"),
                                        "BEFORE_AFTER_CHECK", image_check_result.status)

            history.append(
                {
                    "attempt_number": attempt_number,
                    "proposed_by_user_id": actor.user_id,
                    "proposed_by_name": actor.full_name,
                    "proposed_by_role": actor.role,
                    "remarks": payload.resolution_remarks,
                    "attachments": attachments_dump,
                    "evidence": evidence_dump,
                    "image_check": image_check_dump,
                    "ai_image_detection": resolution_image_detection,
                    "proposed_at": now.isoformat(),
                    "outcome": "pending",
                    "citizen_feedback": None,
                    "responded_at": None,
                }
            )

            updated = await self._repository.update_fields_conditional(
                grievance_id,
                actor=actor,
                expected_statuses=allowed_from,
                updates={
                    "status": "pending_citizen_confirmation",
                    "resolution_note": payload.resolution_remarks,
                    "resolution_proposed_by_user_id": actor.user_id,
                    "resolution_proposed_by_name": actor.full_name,
                    "resolution_proposed_at": now,
                    "resolution_attachments": attachments_dump,
                    "resolution_evidence": evidence_dump,
                    "resolution_image_check": image_check_dump,
                    "resolution_image_detection": resolution_image_detection,
                    "resolution_history": history,
                    "citizen_confirmation_status": "pending",
                    "updated_at": now,
                },
            )
            if updated is None:
                raise ConflictStateError(
                    f"Grievance '{grievance_id}' could not transition to pending citizen confirmation."
                )
        except Exception:
            if uploaded_paths and self._evidence_storage is not None:
                await self._evidence_storage.delete_objects(uploaded_paths)
            raise

        if self._audit is not None:
            await self._audit.record_event(
                event_type="RESOLUTION_PROPOSED",
                actor_type="officer",
                actor_id=actor.user_id,
                entity_type="grievance",
                entity_id=grievance_id,
                metadata={
                    "actor_role": actor.role,
                    "previous_status": current_status,
                    "new_status": "pending_citizen_confirmation",
                    "attempt_number": attempt_number,
                    "remarks_length": len(payload.resolution_remarks),
                },
            )

        if self._notifications is not None:
            try:
                await self._notifications.notify_resolution_awaiting_confirmation(
                    updated, attempt_number=attempt_number
                )
            except Exception as exc:
                logger.warning("Resolution proposal notification skipped (%s).", type(exc).__name__)

        if self._actions is not None:
            try:
                await self._actions.dispatch(
                    event_type="RESOLUTION_PROPOSED",
                    grievance_id=grievance_id,
                    actor_type="officer",
                    actor_id=actor.user_id,
                    correlation_id=f"RES-{attempt_number}",
                    trace_id=existing.get("langfuse_trace_id"),
                    reasoning_summary=f"Resolution proposal #{attempt_number} submitted for citizen confirmation.",
                    payload={
                        "status": "pending_citizen_confirmation",
                        "attempt_number": attempt_number,
                        "department_id": updated.get("department_id"),
                    },
                )
            except Exception as exc:
                logger.debug("Resolution action dispatch skipped (%s).", type(exc).__name__)

        return _to_grievance_response(updated)

    async def citizen_confirm_resolution(
        self,
        grievance_id: str,
        payload: CitizenConfirmResolutionRequest,
        *,
        citizen: UserPublicResponse,
    ) -> GrievanceResponse:
        """Citizen owner confirms resolution, transitioning atomically to final 'closed' status."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        if existing.get("submitted_by_user_id") != citizen.user_id:
            raise OwnershipError("Only the citizen who submitted this grievance can confirm resolution.")

        if existing.get("status") != "pending_citizen_confirmation":
            raise ConflictStateError(
                f"Grievance '{grievance_id}' is not awaiting citizen confirmation."
            )

        now = datetime.now(timezone.utc)
        history = list(existing.get("resolution_history") or [])
        if history:
            latest = dict(history[-1])
            latest["outcome"] = "confirmed"
            latest["citizen_feedback"] = redact(payload.feedback, citizen.full_name, citizen.user_id) if protected(existing) else payload.feedback
            latest["responded_at"] = now.isoformat()
            history[-1] = latest

        updated = await self._repository.update_fields_conditional(
            grievance_id,
            actor=citizen,
            expected_statuses=("pending_citizen_confirmation",),
            updates={
                "status": "closed",
                "citizen_confirmation_status": "confirmed",
                "citizen_confirmed_at": now,
                "resolution_history": history,
                "updated_at": now,
            },
        )
        if updated is None:
            raise ConflictStateError(
                f"Grievance '{grievance_id}' was already confirmed or updated."
            )

        if self._audit is not None:
            await self._audit.record_event(
                event_type="CITIZEN_CONFIRMED_RESOLUTION",
                actor_type="citizen",
                actor_id=citizen.user_id,
                entity_type="grievance",
                entity_id=grievance_id,
                metadata={
                    "actor_role": "citizen",
                    "previous_status": "pending_citizen_confirmation",
                    "new_status": "closed",
                },
            )

        if self._notifications is not None:
            try:
                await self._notifications.notify_resolution_confirmed(updated)
            except Exception as exc:
                logger.warning("Confirmation notification skipped (%s).", type(exc).__name__)

        return _to_grievance_response(updated)

    async def citizen_dispute_resolution(
        self,
        grievance_id: str,
        payload: CitizenDisputeResolutionRequest,
        *,
        citizen: UserPublicResponse,
    ) -> GrievanceResponse:
        """Citizen owner disputes resolution: atomically reopens and triggers escalation."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        if existing.get("submitted_by_user_id") != citizen.user_id:
            raise OwnershipError("Only the citizen who submitted this grievance can dispute resolution.")

        if existing.get("status") != "pending_citizen_confirmation":
            raise ConflictStateError(
                f"Grievance '{grievance_id}' is not awaiting citizen confirmation."
            )

        now = datetime.now(timezone.utc)
        history = list(existing.get("resolution_history") or [])
        attempt_number = len(history) if history else 1
        if protected(existing):
            payload = payload.model_copy(update={k: redact(v, citizen.full_name, citizen.user_id)
                                                  for k, v in payload.model_dump().items() if isinstance(v, str)})
        if history:
            latest = dict(history[-1])
            latest["outcome"] = "disputed"
            latest["citizen_feedback"] = payload.dispute_reason
            latest["responded_at"] = now.isoformat()
            history[-1] = latest

        reopened_count = int(existing.get("reopened_count", 0)) + 1
        updated = await self._repository.update_fields_conditional(
            grievance_id,
            actor=citizen,
            expected_statuses=("pending_citizen_confirmation",),
            updates={
                "status": "escalated",
                "citizen_confirmation_status": "disputed",
                "dispute_reason": payload.dispute_reason,
                "dispute_explanation": payload.additional_explanation,
                "disputed_at": now,
                "reopened_count": reopened_count,
                "reopened_at": now,
                "escalation_reason": "citizen_disputed_resolution",
                "resolution_history": history,
                "updated_at": now,
            },
        )
        if updated is None:
            raise ConflictStateError(
                f"Grievance '{grievance_id}' was already disputed or confirmed."
            )

        escalation_outcome = "skipped"
        if self._sla is not None:
            try:
                await self._sla.trigger_dispute_escalation(
                    updated, reason="citizen_disputed_resolution"
                )
                escalation_outcome = "escalated"
            except Exception as exc:
                escalation_outcome = f"failed:{type(exc).__name__}"
                logger.warning(
                    "Dispute SLA escalation failed for %s (%s).",
                    grievance_id,
                    type(exc).__name__,
                )

        if self._audit is not None:
            await self._audit.record_event(
                event_type="CITIZEN_DISPUTED_RESOLUTION",
                actor_type="citizen",
                actor_id=citizen.user_id,
                entity_type="grievance",
                entity_id=grievance_id,
                metadata={
                    "actor_role": "citizen",
                    "previous_status": "pending_citizen_confirmation",
                    "new_status": "escalated",
                    "reopened_count": reopened_count,
                    "escalation_outcome": escalation_outcome,
                    "dispute_reason_length": len(payload.dispute_reason),
                },
            )

        if self._notifications is not None:
            try:
                await self._notifications.notify_resolution_disputed(
                    updated, attempt_number=attempt_number
                )
            except Exception as exc:
                logger.warning("Dispute notification skipped (%s).", type(exc).__name__)

        if self._actions is not None:
            try:
                await self._actions.dispatch(
                    event_type="CITIZEN_DISPUTED",
                    grievance_id=grievance_id,
                    actor_type="citizen",
                    actor_id=citizen.user_id,
                    correlation_id=f"DISP-{reopened_count}",
                    trace_id=existing.get("langfuse_trace_id"),
                    reasoning_summary="Citizen disputed proposed resolution; grievance reopened and escalated.",
                    payload={
                        "status": "escalated",
                        "reopened_count": reopened_count,
                        "department_id": updated.get("department_id"),
                    },
                )
            except Exception as exc:
                logger.debug("Dispute action dispatch skipped (%s).", type(exc).__name__)

        return _to_grievance_response(updated)

    @staticmethod
    def _build_detection_items(
        *,
        attachments: list[Any],
        evidence_items: list[Any],
        stored_map: dict[str, Any],
        source: str,
        feature_enabled: bool,
        privacy_skipped: bool,
    ) -> list[AIImageDetectionAttachmentItem]:
        """Build staff-only detection items matched strictly by current attachment/image SHA-256."""
        items: list[AIImageDetectionAttachmentItem] = []

        def _append_item(
            *,
            att_id: str,
            filename: str,
            image_hash: str | None,
            valid_image: bool,
        ) -> None:
            if privacy_skipped:
                items.append(
                    AIImageDetectionAttachmentItem(
                        attachment_id=att_id,
                        filename=filename,
                        source=source,  # type: ignore[arg-type]
                        image_hash=image_hash,
                        status="skipped",
                        verdict="uncertain",
                        reasoning="Automated image screening is skipped for sensitive or identity-protected grievances.",
                        disclaimer=AI_IMAGE_DISCLAIMER,
                    )
                )
                return

            if not feature_enabled:
                items.append(
                    AIImageDetectionAttachmentItem(
                        attachment_id=att_id,
                        filename=filename,
                        source=source,  # type: ignore[arg-type]
                        image_hash=image_hash,
                        status="skipped",
                        verdict="uncertain",
                        reasoning="Automated AI image screening is disabled by configuration.",
                        disclaimer=AI_IMAGE_DISCLAIMER,
                    )
                )
                return

            if not valid_image or not image_hash:
                items.append(
                    AIImageDetectionAttachmentItem(
                        attachment_id=att_id,
                        filename=filename,
                        source=source,  # type: ignore[arg-type]
                        image_hash=image_hash,
                        status="skipped",
                        verdict="uncertain",
                        reasoning="Valid image format could not be verified.",
                        disclaimer=AI_IMAGE_DISCLAIMER,
                    )
                )
                return

            raw_stored = stored_map.get(image_hash) if isinstance(stored_map, dict) else None
            matched: AIImageDetectionResult | None = None
            if raw_stored is not None:
                try:
                    candidate = AIImageDetectionResult.model_validate(raw_stored)
                    if candidate.image_hash == image_hash:
                        matched = candidate
                except (ValueError, TypeError):
                    matched = None

            if matched is None:
                items.append(
                    AIImageDetectionAttachmentItem(
                        attachment_id=att_id,
                        filename=filename,
                        source=source,  # type: ignore[arg-type]
                        image_hash=image_hash,
                        status="unavailable",
                        verdict="uncertain",
                        reasoning="Automated image screening is unavailable for this image.",
                        disclaimer=AI_IMAGE_DISCLAIMER,
                    )
                )
                return

            items.append(
                AIImageDetectionAttachmentItem(
                    attachment_id=att_id,
                    filename=filename,
                    source=source,  # type: ignore[arg-type]
                    image_hash=image_hash,
                    status=matched.status,
                    verdict=matched.verdict,
                    reasoning=matched.reasoning,
                    disclaimer=AI_IMAGE_DISCLAIMER,
                    error_code=matched.error_code,
                    checked_at=matched.checked_at,
                )
            )

        for idx, raw_att in enumerate(attachments):
            if not isinstance(raw_att, dict):
                continue
            att_id = str(raw_att.get("id") or f"{source}-{idx + 1}")[:128]
            filename = str(raw_att.get("filename") or f"{source}-{idx + 1}")[:120]
            mime_type = str(raw_att.get("mime_type") or "")
            data_b64 = raw_att.get("data_base64")

            image_hash: str | None = None
            valid_image = False
            if isinstance(data_b64, str) and data_b64 and mime_type in ALLOWED_DETECTION_MIME_TYPES:
                try:
                    raw_bytes = base64.b64decode(data_b64, validate=True)
                    if raw_bytes:
                        image_hash = hashlib.sha256(raw_bytes).hexdigest()
                        valid_image = is_valid_image_bytes(raw_bytes, mime_type)
                except (binascii.Error, ValueError):
                    image_hash = None

            _append_item(
                att_id=att_id,
                filename=filename,
                image_hash=image_hash,
                valid_image=valid_image,
            )

        for idx, raw_ev in enumerate(evidence_items):
            if not isinstance(raw_ev, dict) or raw_ev.get("evidence_type") != "image":
                continue
            ev_id = str(raw_ev.get("evidence_id") or f"{source}-evd-{idx + 1}")[:128]
            filename = str(raw_ev.get("original_filename") or f"{source}-{idx + 1}")[:120]
            mime_type = str(raw_ev.get("mime_type") or "")
            ev_hash = raw_ev.get("sha256") if isinstance(raw_ev.get("sha256"), str) else None
            _append_item(
                att_id=ev_id,
                filename=filename,
                image_hash=ev_hash,
                valid_image=bool(ev_hash and mime_type in ALLOWED_DETECTION_MIME_TYPES),
            )

        return items

    async def get_image_detection_report(
        self,
        grievance_id: str,
        *,
        actor: UserPublicResponse,
        feature_enabled: bool,
    ) -> AIImageDetectionResponse:
        """Return staff-only advisory AI image screening results within authorized scope."""
        if actor.role not in {"officer", "admin"}:
            raise OwnershipError("Only authorized officers and administrators can view image screening.")

        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        if actor.role == "officer" and actor.department_id:
            doc_dept = existing.get("department_id")
            if doc_dept and doc_dept != actor.department_id:
                raise OwnershipError(
                    "Officers cannot access image screening for grievances assigned to another department."
                )

        privacy_skipped = (
            existing.get("is_sensitive") is not False
            or existing.get("identity_hiding_required") is not False
            or bool(existing.get("requires_human_review", False))
        )

        complaint_map = (
            {} if privacy_skipped else (existing.get("complaint_image_detection") or {})
        )
        resolution_map = (
            {} if privacy_skipped else (existing.get("resolution_image_detection") or {})
        )

        complaint_items = self._build_detection_items(
            attachments=list(existing.get("attachments") or []),
            evidence_items=list(existing.get("complaint_evidence") or []),
            stored_map=complaint_map,
            source="complaint",
            feature_enabled=feature_enabled,
            privacy_skipped=privacy_skipped,
        )
        resolution_items = self._build_detection_items(
            attachments=list(existing.get("resolution_attachments") or []),
            evidence_items=list(existing.get("resolution_evidence") or []),
            stored_map=resolution_map,
            source="resolution",
            feature_enabled=feature_enabled,
            privacy_skipped=privacy_skipped,
        )

        return AIImageDetectionResponse(
            grievance_id=grievance_id,
            feature_enabled=feature_enabled,
            screening_skipped_for_privacy=privacy_skipped,
            disclaimer=AI_IMAGE_DISCLAIMER,
            complaint_images=complaint_items,
            resolution_images=resolution_items,
        )

    async def get_evidence_signed_urls(
        self,
        grievance_id: str,
        *,
        actor: UserPublicResponse,
    ) -> EvidenceSignedUrlsResponse:
        """Authorize caller and mint short-lived signed URLs for private Supabase evidence."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        if actor.role == "citizen":
            if existing.get("submitted_by_user_id") != actor.user_id:
                raise OwnershipError("You can only view evidence for grievances you submitted.")
        elif actor.role == "department_user":
            if not actor.department_id or existing.get("department_id") != actor.department_id:
                raise OwnershipError("You can only access evidence assigned to your department.")
        elif actor.role == "officer":
            if actor.department_id:
                doc_dept = existing.get("department_id")
                if doc_dept and doc_dept != actor.department_id:
                    raise OwnershipError("Officers cannot access another department's evidence.")
        elif actor.role != "admin":
            raise OwnershipError("You do not have permission to access grievance evidence.")

        pairs: list[tuple[str, dict[str, Any]]] = []
        for item in existing.get("complaint_evidence") or []:
            if isinstance(item, dict):
                pairs.append(("complaint", item))
        for item in existing.get("resolution_evidence") or []:
            if isinstance(item, dict):
                pairs.append(("resolution", item))

        now = datetime.now(timezone.utc)
        if not pairs:
            return EvidenceSignedUrlsResponse(grievance_id=grievance_id, items=[], generated_at=now)

        if self._evidence_storage is None or not self._evidence_storage.is_enabled:
            raise EvidenceStorageUnavailableError(
                "Private evidence storage is disabled or unconfigured."
            )

        signed_items: list[EvidenceSignedUrlItem] = []
        for source, item in pairs:
            storage_path = str(item.get("storage_path") or "")
            if not storage_path:
                continue
            signed_url, ttl = await self._evidence_storage.create_signed_url(storage_path)
            signed_items.append(
                EvidenceSignedUrlItem(
                    evidence_id=str(item["evidence_id"]),
                    source=source,  # type: ignore[arg-type]
                    evidence_type=item["evidence_type"],
                    mime_type=item["mime_type"],
                    original_filename="evidence" if protected(existing) else str(item.get("original_filename") or "evidence"),
                    size_bytes=int(item["size_bytes"]),
                    duration_seconds=item.get("duration_seconds"),
                    signed_url=signed_url,
                    expires_in_seconds=ttl,
                )
            )

        return EvidenceSignedUrlsResponse(
            grievance_id=grievance_id,
            items=signed_items,
            generated_at=now,
        )
