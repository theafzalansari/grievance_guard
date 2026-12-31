# GrievanceGuard · Team ResolveX

[Download the presentation](Project_Presentation.pptx) · [Open the demo guide](../03_Demo/README.md) · [Inspect the extension tests](../04_Test_Cases/extensions.json)

## Implementation notes for the slides

- **Slide 3 — Voice access.** The browser Voice Companion supports Marathi, Hindi and English. The phone link is a partial IVR pilot.
- **Slide 4 — Photo evidence.** The submitted app uses **five days (120 hours)** from camera capture to server receipt. An otherwise eligible original passes the time check at exactly 120 hours and fails one second later. Duplicate, editing and future-time checks still apply. The [boundary tests](../04_Test_Cases/tests/test_evidence_integrity.py) show both outcomes.
- **Slide 6 — Current verification.** The merged submission includes the photo checks and the bundled policy fixtures. The latest local run passed **357 backend tests** and **204 frontend tests**. [GitHub Actions](https://github.com/theafzalansari/team_resolve_x/actions) runs the backend tests, frontend build and frontend tests on each push to main.
