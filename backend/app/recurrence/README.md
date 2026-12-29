# Extension 06 • Recurring hotspots

## Explain it to the judges

Five residents describing one leak produce five references and one incident. Three leaks with an intervening citizen-confirmed closure before each return produce three incidents. The officer can open the dates and IDs behind each decision. If road damage appears around the same time in that locality, inspect pipe joints and road bedding together. The records cannot establish a cause or assign fault.

## Integrate

The feature is read-only. The branch deliberately leaves shared registration and frontend files untouched. The integrator should add these two lines to backend/app/api/router.py, with the import next to the GIS import and inclusion after the existing GIS router.

~~~python
from app.recurrence.router import router as recurrence_router

api_router.include_router(recurrence_router)
~~~

The existing main.py mounts api_router under /api/v1. Do not register the new router twice. No startup hooks, migration of records, new environment variables, model access or extra packages are required. Use the existing authenticated client.

~~~http
GET /api/v1/recurrence/hotspots?district=Nanded&taluka=Hadgaon&from_date=2024-01-01&through_date=2025-12-31
~~~

District defaults to Nanded. Match stored district and taluka spelling exactly. Use inclusive UTC dates over at most 1,096 days ending today or earlier. This filters by submission date and suppresses later confirmation dates. It uses current case status, memberships and permissions, so it cannot reconstruct past database states. Missing taluka or invalid date range returns 422. No evidence returns 200 with empty findings. Capacity overflow returns 503. Allow database errors to fail the request.

- Authentication uses require_roles. Expect 401 for anonymous, 403 for citizens or unassigned department accounts. As in GIS, department accounts and department-bound officers see only their own department. Admin and unbound officers can review across departments. No caller-selected department override. A water officer may therefore see no road evidence.
- Both the record and the current grievance_categories master must explicitly clear both protection flags. Missing or contradictory policy excludes the record. When Extension 01 changes the active master source, bind the repository to its authoritative snapshot before enabling this route. Keep a single active record per category. Recheck protection after each activation.
- Render report_count separately from distinct_incident_count. Display the full uncertainty list, hypothesis and recommendation together. Expand episodes to show the references, submission dates, resolution dates, basis and follows_repair. Show related_road_reports as supporting C001 records without adding them to the C003 count. Open individual cases only via existing authorized case endpoints. Keep results private and out of citizen timelines and analytics logs. No changes to GlassBox or DecisionTimeline are needed.
- Use the response district and taluka for GIS. Only administrative centroids are returned. Null centroids belong in an unmapped list. Area numbers apply to one response only. Locality labels are limited to matching names in visible original synthetic history. Live locality free text stays internal. A missing locality is isolated by reference or known incident and cannot produce a recurrence claim. Avoid showing a centroid as an incident site.
- example.json is a synthetic response generated via TestClient from demo() in tests/test_recurrence_intelligence.py. For a real V1 history control use Biloli with the same dates. Kuntur C003 has GRV-00359, GRV-00602 and GRV-00145. GRV-00602 closed on 2025-09-05 with an inspection task. The Oct 27 report warrants review. A completed repair is unverified.

## Algorithm and limits

1. Fetch at most 500 newest eligible reports per source plus a sentinel. Read existing grievances and grievance_history only. Original history lacks district and belongs to Nanded. Use existing V1 dataset ingestion. Never ingest policy examples. Query incident_clusters in one batch for live IDs, projecting only intersecting members. Include historical cluster memberships and direct incident links. No writes to cases, SLA clocks, clusters or department work orders.
2. Partition by district, taluka, whitespace-normalized case-insensitive locality and category. Within each partition collect shared incident IDs first. Merge otherwise unlinked reports within seven days of the episode start unless a dated repair intervenes or explicit IDs differ. Never union unrelated categories. Conflicting memberships suppress recurrence. IDs spanning different locality spellings can appear in separate findings. Counts are per finding.
3. A closed or resolved live case with confirmed citizen status and a valid confirmation date supplies a repair proxy. A submission must fall on a strictly later UTC day to count as a return. A subsequent follower in the old incident beyond its last confirmation invalidates that boundary. Disputed or reopened statuses, proposed work, historical human-only resolutions and AI closures provide no such proof. Historical dates remain visible. The original history alone can reveal repeated reports but cannot verify physical completion.
4. Count conservatively using the greater of unique incident IDs and one plus supported adjacent repair boundaries. Episodes can outnumber distinct incidents. Repeated episodes with no supported return are uncertain. Missing IDs, administrative closure and concurrent faults can cause undercounting. A recurring finding signals at least one supported return. It does not prove the same asset failed.
5. For recurring C003, binary-search sorted episode dates for C001 reports in the same area within 30 days either side. No all-pairs search. The seven-day grouping and 30-day association are review heuristics chosen for this module. Timing uses submission as a proxy for onset. No exact point data exists in the base grievance model. No LLM or provider is involved.

The read cap applies separately to each source. Show a prominent partial-data notice when truncated is true and query a narrower period. Never sum overlapping windows. Reject more than 500 category rows or matching clusters. Cluster work depends on matched membership array sizes. Grouping and sorting cost O(n log n) plus membership processing. Independent Mongo reads do not promise a transactional snapshot under concurrent changes.

## Index checklist for the database owner

Use the existing unique category_id, grievance_id and cluster_id indexes. Review existing indexes first. Suggested additional indexes in mongosh follow. These commands were not executed.

~~~javascript
db.grievances.createIndex({"location.district":1,broad_location_taluka:1,submission_date:-1,grievance_id:1})
db.grievance_history.createIndex({broad_location_taluka:1,submission_date:-1,grievance_id:1})
db.incident_clusters.createIndex({grievance_ids:1})
~~~

For heavy department traffic add equivalent scoped indexes with department_id before submission_date. Confirm the equality prefix, sort and examined counts using explain on a disposable database. Membership uses a multikey lookup, server-side intersection and a three-second aggregation timeout. Query plans and latency on live MongoDB have not been measured.

## Offline verification

From the isolated checkout with the existing test dependencies installed, use PowerShell.

~~~powershell
$py = 'C:\Space C (Coding)\Projects\grievance_guard\backend\.venv\Scripts\python.exe'
$env:PYTHONPATH = "$env:TEMP\gg-stability29\.deps"
& $py -B -m pytest -p no:cacheprovider -q tests/test_recurrence_intelligence.py
~~~

The local dependency overlay is specific to this machine. The new suite mounts only the recurrence router, substitutes synthetic authenticated users and asynchronous collection doubles, and validates the original three CSVs with the existing loader. It does not use a Mongo server, external AI, or notifications. Compare the saved response through test_example_matches_api. After wiring, separately smoke-test application registration, real role sessions and query plans against disposable local infrastructure.
