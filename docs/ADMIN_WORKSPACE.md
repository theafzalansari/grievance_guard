# GrievanceGuard — Administrator Operational Workspace

## Navigation
1. **Overview** (`/app/admin/overview`)
2. **Grievances** (`/app/admin/grievances`)
3. **Departments** (`/app/admin/departments` & `/app/admin/departments/:departmentId`)
4. **Officers** (`/app/admin/officers` & `/app/admin/officers/:userId`)
5. **Activity & Audit** (`/app/admin/activity`)
6. **Incident Map** (`/app/admin/incident-map` — GIS integration placeholder)
7. **Account Management** (`/app/admin/users`)
8. **Settings** (`/app/settings`)

## Dashboard Metrics & Calculations
- **KPIs**: `total_grievances`, `submitted` (`submitted` + `triaged`), `in_progress` (`in_review` + `reopened`), `pending_citizen_confirmation`, `resolved` (`resolved` + `closed`), `escalated`, `overdue_breached` (evaluated via `SlaService.evaluate_grievance_sla`).
- **Department Performance**: `staff_count`, `total_assigned`, `pending`, `resolved`, `overdue`, `escalated`, `resolution_rate` (`resolved / total_assigned * 100`), `avg_resolution_hours` (mean completion hours across resolved/closed cases, or `null` when unavailable).
- **Officer Performance**: `assigned_grievances`, `pending`, `resolved`, `overdue`, `escalated`, `avg_resolution_hours`, `last_activity_at` (latest recorded `audit_logs` timestamp, or `null` when unavailable).

## Assignment & Reassignment Integrity
- `POST /api/v1/admin/grievances/{grievance_id}/assign` validates target `department_id`, validates `assigned_staff_user_id` is active and belongs to the target department (for `department_user`), enforces a mandatory `reason` when changing department or officer, appends to `assignment_history`, records `GRIEVANCE_ASSIGNED` / `GRIEVANCE_REASSIGNED` in `audit_logs`, and dispatches an action via Phase 16 `ActionDispatcher`.

## RBAC
- All `/api/v1/admin/*` endpoints enforce `Depends(require_admin)`. Officers, department users, and citizens receive `403 Forbidden`.
