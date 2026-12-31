# Feature 7 - nearby reports

Signed-in citizens get one suggestion during AI intake. No typing requests or extra generation.
Live Policy Engine determines the department. The category ID identifies the subcategory.
Explicit public classification, current routing, matching district and taluka and a shared
village/city or finer locality are required. Conflicting named streets and known conflicting
water issues veto a match. The form has no verified coordinates. No geocoder is used.

* CLUSTER_TIME_WINDOW_DAYS defaults to 30 for reports and incidents.
* DUPLICATE_SIMILARITY_THRESHOLD defaults to 0.82 inclusive for cosine similarity.
  CLUSTER_SIMILARITY_THRESHOLD remains 0.78 for officer clustering.
* Search the latest 64 eligible candidate records and batch their memberships.
  Compare one query vector with compatible stored vectors and generate at most three
  missing vectors. Legacy unlabelled vectors must have the same dimension.
  The per-process cache holds at most 128 vectors keyed by text digest for five minutes.
  A four-second search timeout skips advice. Linking has a separate five-second MongoDB budget.
* The legacy cluster_id suggestion field holds a 30-minute MAC bound to the owner,
  source, incident, category, department and policy version. Use the same existing
  ANALYSIS_TOKEN_SECRET on all replicas. An expired or invalid selection files independently.
  Retries must reuse Idempotency-Key. Follow preserves the normal submission and SLA,
  then locks the source and new report inside one MongoDB transaction. Only the existing
  incident needs a department dispatch. Report count means unique grievance IDs.
  Progress notifications are in-app and keyed by transition and citizen.
* MongoDB transactions require a replica set. The startup index declarations add
  grievances(category_id, department_id, submission_date descending), sparse
  grievances(followed_cluster_id), and incident_clusters(grievance_ids). Keep the
  existing unique submission _id, cluster_id and notification idempotency indexes.
  Before introducing a partial unique multikey index for active/monitoring memberships,
  audit old clusters for overlapping members.

## Isolated demo

Use a disposable replica set, mocked AI intake and embeddings, disabled delivery and
synthetic citizen accounts. Never use shared data. Use C003, D002, district Pune,
taluka Haveli, locality Ward 4 and matching unit vectors for the leakage examples.

1. Sign in as citizen A. At /citizen/submit file a water pipeline leakage at Ward 4,
   Haveli, Pune. Keep the ID. Leave it active and unclustered.
2. As citizen B enter 'Water pipe leaking in Ward 4, Haveli, Pune' and click
   Understand my complaint. Check that the dialog shows one report and no ID.
3. Choose Follow This Grievance, review the form, confirm and submit. Look up the
   second ID at /citizen/my-grievances and /citizen/track. Expect two related reports.
4. As an officer change the incident to monitoring at /app/clusters. Check B's
   notifications. Resolving the incident must leave both individual cases open.
5. Before resolving, repeat step 2 with Raise New Grievance. Submit and run cluster
   detection. Check that the third report stays separate and the count stays two.
6. Try contaminated water or another locality. Expect no suggestion. Resolve the
   incident and repeat the original text to check recurrence.

For a reproducible local fixture without a database or API keys, run
python 01_Source_Code/Other_Files/verify.py 04_Test_Cases/tests/test_feature7_nearby_incident.py
and, from the root, npm --prefix 01_Source_Code/Frontend test -- Feature7NearbyIncident.
