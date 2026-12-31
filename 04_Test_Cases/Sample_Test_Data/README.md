# Synthetic test data

- [Policy updates](../../01_Source_Code/Database/HackFusion_Policy_Updates.zip) contains the supplied V2, V3 and V4 rules, 8,000 input cases per version and four invalid V3 masters. Only the four configuration CSVs in a valid version belong in the activation form. Keep the 24,000 test inputs out of history and retrieval.
- [Policy reference](policy_reference.zip) contains the comparison columns from the team's independent acceptance-kit calculation. The test joins by `version` and `test_id` and checks department, due date, review, identity masking, missing and invalid fields, evidence mode, supervisor hours and senior hours. The [test](../tests/test_night_acceptance.py) runs the actual policy engine on each input. The application never reads this reference file.
- [Clock and offline scenarios](scenarios.json) contains ESC, MISS and OFFLINE from the synthetic acceptance kit. The backend checks the clock events and the missing fields after the V4 change. [Frontend tests](../../01_Source_Code/Frontend/src/test/AfzalContinuity.test.tsx) exercise connection loss and receipt recovery.
- [Sample policy request](policy_request.json) can be posted to `/api/v1/live-policy/evaluate`. Under V4, expect `days_seen` as the only missing answer. False is a valid answer for `access_blocked`.
- [Hadgaon example](../../01_Source_Code/Backend/app/recurrence/example.json) shows the response structure, repair boundaries, related reports and uncertainty.
- [Photo fixtures](../tests/test_field_verification_ext4.py) generate synthetic images, copies and crops in memory. [Camera metadata tests](../tests/test_evidence_integrity.py) cover EXIF, age and reuse.

Run `python 01_Source_Code/Other_Files/verify.py --extensions` from the root. The runner unpacks both archives into a temporary directory. All records and contacts in these samples are fictional.
