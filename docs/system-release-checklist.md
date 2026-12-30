# Maths Pathshala — Phase 8 release checks

Run from repository root (Node.js 22+):

```sh
node --test tests/*.test.mjs
```

The regression suite covers the admin workspace, monthly attendance, service and form configuration, admissions CRM, academic management, exam ranking/publication planning, parent result messages, and student navigation. The cross-module tests use synthetic fixtures for attendance formats, concurrent profile edits, homework targeting, score metadata preservation, fee labels and admission lifecycle.

## Live acceptance checks (owner-controlled test account)

Use a designated dummy student only, preferably in a separate test batch/project. Do not submit real admission enquiries, send messages to parents, or edit real student results merely to test.

- [ ] Public site: homepage, admission form, service links and student login dialog.
- [ ] Admin sign-in: access authorized; all eight departments and dropdowns open.
- [ ] Student login: Home shows all panels; each bottom navigation item opens the correct focused view; sign out and sign in as the dummy student on a second account confirms isolation.
- [ ] Attendance: record Present, Absent and No Class on test dates; compare exact month in Admin report and Student calendar; export and print; confirm existing dates remain intact.
- [ ] Academic: assign and verify homework for the dummy batch; see filters, notes, syllabus and notice in student portal.
- [ ] Accounts: compare Paid/Due status without showing amounts on Student.
- [ ] Admission: in a test project submit a dummy enquiry; follow up, select, onboard, link once and confirm duplicate protection.
- [ ] Examination: test both online and hard-copy marks; validate allotment, answer autosave, timer, submit, result publication, absent rank, response sheet, and re-evaluation after answer key change.
- [ ] Repeat on phone, tablet and desktop; confirm actual rendering and no horizontal overflow.

## Release safety

No migration is required for this release. Do not change production Firebase rules or permissions to make a test pass. Server rules and authenticated end-to-end operations require separate verification; a passing local test is not proof of live authorization. Keep the previous working deployment available for rollback. Stop a release if an exam is active.

## Design 3.0 — final release (30 December 2026)
- Automated regression: 55 tests (including shared public-video validation, duplicate filtering, atomic publishing integration, and bounded optional exam catalog reads).
- Static HTML check: nine entry pages, no duplicate static IDs. Inline JavaScript syntax checked for the seven application entry pages; missing manifest and icon references removed (both absent on main).
- Client-side injection hardening: dynamic video titles and IDs, batch labels, legacy admin score rows, record previews and image attributes are escaped or validated; no database rules modified.
- Public YouTube settings now publish through a single Firestore batch to the administrative settings and public cache. Confirm with an owner-authorized dummy video before relying on it in production.
- Optional exam catalog reads have an 8-second dashboard deadline. The separate attempt window is unchanged; incomplete online results are explicitly marked. Refresh retries against existing test data.
- Browser smoke test blocked: Chromium executable wrapper had no underlying browser binary. Local tests do not certify actual device layout, Firebase security rules, or authenticated end-to-end workflows. Use the live acceptance checks above before declaring those verified.
