# Datasets & Phase 1 MongoDB Ingestion

> **Synthetic Data Disclaimer:** All CSV files in this directory are **synthetic demonstration datasets** created for HackFusion 4.0. They do not represent real citizen complaints, official government contacts, or live municipal records.

## 1. Dataset Files & MongoDB Destinations

| CSV File | Expected Records | MongoDB Collection | Unique Key | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `grievance_category_master.csv` | 30 | `grievance_categories` | `category_id` | Category/subcategory definitions, responsible department, default assignee, SLA days, sensitive/identity-hiding flags, and auto-resolution policy |
| `department_directory.csv` | 20 | `department_directory` | `department_id` | Synthetic department directory, service scope, jurisdiction mapping, and demo routing channels |
| `mock_grievance_history.csv` | 800 | `grievance_history` | `grievance_id` | Historical synthetic grievance records for similarity retrieval preparation, duplicate detection, and SLA analysis |

> **Isolation Guarantee:** Dataset ingestion writes **only** to `grievance_categories`, `department_directory`, and `grievance_history`. Operational collections (`grievances`, `departments`, `counters`) are never modified, dropped, or cleared by ingestion.

## 2. Environment Variables

Configure these in the repository root `.env` (never commit `.env` or real credentials):

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DATABASE=grievance_guard
DATASET_INGESTION_ENABLED=true
```

- `DATASET_INGESTION_ENABLED`: Defaults to `true`. Set to `false` to skip automatic startup synchronization.

## 3. Automatic Startup Ingestion Flow

When FastAPI starts (`01_Source_Code/Backend/app/main.py` lifespan):
1. Loads settings and establishes the asynchronous PyMongo connection (`AsyncMongoClient`).
2. Verifies connectivity via `ping` and creates all required indexes.
3. If `DATASET_INGESTION_ENABLED=true` and MongoDB is connected, loads and validates all three CSV files **before** any database writes.
4. Performs idempotent `bulk_write` upserts (`UpdateOne(..., upsert=True)`) keyed by `category_id`, `department_id`, and `grievance_id`.
5. Logs per-dataset expected, validated, inserted, updated, and failed counts. Repeated startups with unchanged CSVs report zero inserts/updates.

## 4. Validation Rules

- **File & Schema:** All three CSV files must exist, be readable UTF-8 CSVs, and contain all required columns without extra unmapped columns.
- **Primary Keys:** `category_id`, `department_id`, and `grievance_id` must be non-empty and unique within their files.
- **Foreign Keys:**
  - `grievance_category_master.responsible_department_id` → `department_directory.department_id`
  - `mock_grievance_history.category_id` → `grievance_category_master.category_id`
  - `mock_grievance_history.department_id` → `department_directory.department_id`
- **Types:** Boolean flags (`sensitive`, `identity_hiding`, `auto_resolution_allowed`, `is_real_contact`, `ai_auto_closed`) are converted to Python `bool`; `sla_days` is converted to positive `int`; `submission_date` (required) and `resolution_date` (optional) are parsed as ISO `YYYY-MM-DD` UTC dates.
- **Policy Integrity:** `grievance_categories` policy flags remain authoritative. Historical records cannot weaken `sensitive` or `identity_hiding` flags, and `ai_auto_closed` is stored strictly as a historical fact.

## 5. Indexes Created

- **Unique:** `grievance_categories.category_id`, `department_directory.department_id`, `grievance_history.grievance_id`
- **Non-unique (`grievance_history`):** `category_id`, `department_id`, `submission_date`, `status`

## 6. Troubleshooting & Verification

- **Ingestion skipped (`MongoDB connection is unavailable`):** Verify `MONGODB_URI` in `.env` and check `GET /api/v1/health/ready`.
- **Validation error on startup:** Check the backend logs for `[<filename>] Row <N>: ...`. No partial writes occur when validation fails.
- **Verify imported counts:** Inspect startup logs or query `grievance_categories` (30), `department_directory` (20), and `grievance_history` (800) in MongoDB.
