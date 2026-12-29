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
