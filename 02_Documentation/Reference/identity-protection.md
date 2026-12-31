# Citizen identity protection

## Data and access

Both submission formats accept an optional strict boolean `identity_protected`. The server combines opt-in with sensitive-category rules, identity hiding and signed policy decisions. Turning the switch off cannot weaken those decisions. Opting in requires human review and blocks automatic resolution and external image analysis.

MongoDB keeps the existing `submitted_by_user_id` ownership reference. New protected records carry `identity_protected: true`, UTC `identity_protection_enabled_at` and `identity_protection_policy_version` set to `identity-v1`. Older documents inherit protection from either existing policy flag at read time. No bulk migration or index change is required. No historical enablement date is inferred on reads.

| Viewer | Protected case access |
| --- | --- |
| Citizen owner | Own account and tracking, notifications, evidence and resolution responses |
| Other citizen | Authenticated detail request denied |
| Officer | Operational record and badge within existing permissions, no submitter ID |
| Department | Department-scoped operations and badge, no submitter ID |
| Administrator | Operational record and badge, no identity reveal |
| Public | Restricted tracking summary without narrative, evidence or precise location |

No exceptional reveal route was added. The application has no separate authorization grant for this use. Database and immutable audit access remain privileged. Audit reads hide citizen attribution before actor filtering. Admin notification monitoring masks citizen recipient IDs and delivery errors for all citizen cases to prevent cross-referencing. Actual delivery still needs the recipient address.

## API coverage

Paths are relative to `/api/v1`.

- `POST /grievances` and `POST /grievances/with-evidence` accept the choice, including retries.
- `GET /grievances`, `GET /grievances/{id}`, grievance updates, status, assignments, proposed resolutions and evidence URLs use protected projections or safe filenames.
- Citizen overview, grievance list, detail, confirmation, dispute and recovery use existing account ownership. Department grievance lists and updates, dashboard summary, admin case management and activity feeds use the shared projections.
- SLA summaries, GIS hotspot details, audit and notification monitoring, AI intake analysis and Copilot tools use restricted data. Outbound webhook filtering includes nested lists. No dedicated grievance export route was identified.

## Manual verification in a test environment

1. Disable live email, AI and webhook integrations. Use synthetic accounts in separate browser profiles. Keep officer authentication enabled.
2. File an ordinary case with protection off, then one with it on. Check the switch, review screen, receipt, tracking and restored drafts in English, Hindi and Marathi. Repeat with mobile width and keyboard navigation.
3. Choose a sensitive category with the switch initially off. Verify enforced protection, manual review and disabled auto-resolution. Submit synthetic evidence and check the displayed filenames.
4. Inspect network responses as officer, department and admin. Search by tracking ID and check the queue, activity, notifications, evidence links and Copilot context. Verify the owner ID and contacts are absent. Try the detail link as another citizen and as a signed-out visitor.
5. Assign, reassign and propose resolution. Dispute as the owner, re-propose and confirm. Verify status notices in the fake delivery sink and inspect mock webhook payloads.

## Limits

Protection covers the account association. Text redaction is best effort. People may identify themselves through wording, other names, documents, faces, audio, landmarks or embedded media metadata. No media anonymization or retroactive provider recall is performed. Enable protection before using optional AI or voice services. Existing local drafts and privileged database records require device and database access controls. Use separate authenticated profiles when testing roles because browser tabs share cookies.
