# Afzal · Extensions 5 and 7

Local branch `feature/continuity` starts at `0176cbb2a377b7adfbb39ea9302acdc3b331a7fe`. The requested base `4d82fe6` and verified Phase 4 keyed client were unavailable. Review against the tested handoff before merging. The ZIP and PDF are reference inputs only. No policy activation, deployment, email or external delivery was performed.

## What is ready

- `frontend/src/continuity/recovery.ts` contains IndexedDB recovery and the Phase 4 adapter interface. `store.ts` shares pending status and refreshed disputes through Redux. `status.tsx` exports PendingStatus and SlaStatus. Dependencies are in frontend/package.json and package-lock.json.
- `frontend/src/pages/SubmitGrievancePage.tsx` mounts the adapter for authenticated citizens. Without a provider it retains existing unkeyed submission and never queues an unsafe retry.
- `backend/app/services/continuity.py` records stage, due time, trigger, history and mock notices atomically on the same grievance. It projects redacted events into audit_logs for the existing audit_timeline. `sla_service.py` accepts an injected clock and policy lookup, and checks reminders and escalation in the existing scheduled batch. Without a lookup the original escalation path remains active.
- `tests/test_afzal_continuity.py` and `frontend/src/test/AfzalContinuity.test.tsx` use synthetic records, a Mongo update double, fake IndexedDB and a mock keyed gateway.

## Proposed shared changes for the integration owner only

These excerpts are unapplied. The adapter import names below are proposed bindings, pending the Phase 4 and policy handoffs.

```diff
--- frontend/src/App.tsx
+++ frontend/src/App.tsx
+import { ContinuityGateway } from './continuity/recovery'
+import { gateway } from './continuity/phase4Adapter'
-          <AppRouter />
+          <ContinuityGateway.Provider value={gateway}>
+            <AppRouter />
+          </ContinuityGateway.Provider>
```

Provide one stable Gateway instance. Bind Questions to Dhiraj's renderer and policy to Kunal's server lookup using category ID, taluka and typed answers_json. Return version, fields, missing_fields, invalid_fields, department_id, assigned_department, sensitive, identity_hiding and requires_human_review. Review and submit must use the same server snapshot. Never send the whole local draft to the policy endpoint.

Bind submit to the verified Phase 4 JSON and multipart clients using request.key and request.version. Use request.payload and, for multipart, draft.evidenceImageFiles and draft.selectedVideo?.file. Obtain current credentials from the existing session. Supply the transient analysis token only when available. Revalidate on the server at commit. Reconcile by authenticated owner and key, returning the original grievance, processing, or absent. Return absent only for a definitive non-commit with no outstanding writer. Throw on uncertainty. Never derive ownership from a client-supplied user ID. Do not enable automatic retries against the current unkeyed endpoints.

```diff
--- frontend/src/contexts/AuthContext.tsx
+++ frontend/src/contexts/AuthContext.tsx
+import { signOutContinuity } from '../continuity/store'
   const logout = useCallback(async () => {
     try {
       await logoutUser()
     } finally {
       setUser(null)
       setStatus('unauthenticated')
       setSessionExpired(false)
+      if (user) await signOutContinuity(user.user_id)
     }
-  }, [])
+  }, [user])
--- frontend/src/components/CitizenResolutionPanel.tsx
+++ frontend/src/components/CitizenResolutionPanel.tsx
+import { disputeAndRefresh as disputeCitizenResolution } from '../continuity/store'
 import {
   confirmCitizenResolution,
-  disputeCitizenResolution,
   type CitizenGrievanceSummary,
 } from '../services/roleWorkspaceService'
```

Wire cleanup before enabling the gateway. Clear on explicit logout and confirmed account changes. Do not purge on a temporary offline auth failure. Recovery runs when the authenticated submit page mounts or reconnects. Cold offline access to the application shell and auth restoration remain outside this page. IndexedDB contains private report data on the device until success or cleanup. No auth or analysis credentials are persisted by this feature.

```diff
--- backend/app/api/sla.py
+++ backend/app/api/sla.py
+from app.live_policy.adapter import continuity_lookup
     return SlaService(
+        policy_lookup=continuity_lookup(database),
         grievance_repository=GrievanceRepository(database),
--- backend/app/api/citizen.py
+++ backend/app/api/citizen.py
         data["sla"] = {
+            "risk_classification": sla.risk_classification,
+            "stage": doc.get("sla_stage", "duty"),
+            "humanAttention": bool(doc.get("human_attention_required")),
+            "notification": ((doc.get("sla_notifications") or [{}])[-1]).get("status"),
             "sla_status": sla.sla_status,
```

The lookup is an async callable taking the stored case. Resolve category_id and taluka on the server. Return version, due_at or sla_days, assignee, escalation_hours and owners with distinct authorized supervisor and senior staff IDs. The ZIP has department labels, not staff accounts. Use the server's demo staff mapping. Keep policy_version, due_at and sla_days on each open case in sync during activation. Keep sla_stage_due_at separate. A mismatched version defers transition. V1–V3 default to 24|12. All 60 V4 master rows parsed, with 13 using 12|6 and 47 using 48|24.

The existing authorized dispute handler and scheduler already obtain get_sla_service. Preserve the existing ownership check and conditional reopen. The post-dispute GET refreshes the new deadline. Use only the redacted status fields above in the citizen response and extend CitizenGrievanceSummary.sla accordingly. Dhiraj can render `<SlaStatus {...detail.sla} />` when present, using `useContinuity().cases[id]` for refreshed detail. Never expose stored recipients or private evidence on public traces.

## Verification

15 backend tests passed across test_afzal_continuity, test_phase8_sla_clusters_audit, test_phase14_resolution_dispute and test_phase15_predictive_sla_priority. 21 frontend tests passed across AfzalContinuity, SubmitGrievancePage, SubmitGrievanceVoice and Phase14ResolutionDispute. Frontend build and scoped lint passed. Backend dependency deprecations and Vite chunk/import warnings remain. No failing targeted tests. Real Mongo concurrency, full offline navigation and the live UI-to-API replay still require integrated verification.

For the demo, set the injected UTC clock to Dec 29, 2026. Dispute an authorized pending C001 resolution one hour later. With 12|6, expect supervisor at hour 1, senior at hour 13 and human intervention at hour 19. Repeat each tick and inspect one history item and one mock notice per transition. Check the same ID, original submission, evidence and earlier deadlines. Separately leave a high-priority resolution pending for 24 hours. Expect one reminder and human review, with no acceptance. The reminder interval is configurable and an earlier due date brings the check forward.
