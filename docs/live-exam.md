# Live exam controls

Use the live test panel during an active exam. Pauses last 1–240 minutes and automatically end even if the admin leaves. Resume early to return unused pause time. A paper allows eight breaks. Individual time extensions preserve other students' deadlines.

Force submit requests a submission from the student's running browser. Check the submission record before closing the exam. Offline answers require reconnection while submissions are still allowed. Force all also blocks new starts. Reopen works during the live window for an unevaluated submission. It archives the previous submission, restores answers and gives at least the selected remaining time.

For an objective question, bonus awards full marks and drop removes the question's marks from the total. Review hard-copy marks before changing totals.

## Before release

Compare the deployed Firestore rules with the saved Permanent Delete After Fee Migration baseline. Apply the relevant changes from live-exam.rules.patch to a local copy of firestore.rules, retaining any newer rules. Test the resulting rules before deploying them alongside the client changes. The patch alone is not a complete rules file.

## Local browser check

Use an empty Firestore emulator on 127.0.0.1 port 8879 with project demo-pathshala. Load a test copy of the patched rules with the admin email replaced by owner@example.org. Never deploy the fixture. The harness uses mock identities, mounts the real control panel with a seeded attempt, and blocks external requests.

With Firebase JS 10.14.1, esbuild, Python Playwright and Chromium installed, run from the repository root.

```sh
esbuild tests/emulator/sdk.mjs --bundle --format=esm --outfile=/tmp/exam-test-sdk.mjs
EXAM_TEST_SDK=/tmp/exam-test-sdk.mjs python tests/emulator/live.py
```

Set CHROME_PATH for a custom Chromium executable.

## Monitoring and results

Open Student monitor inside a live test to filter by status or search by student ID. The clock follows the exam schedule and individual extensions. It cannot establish that a device is online. A cached snapshot may be stale.

After closing and the submission grace period, open the paper and expand Result analysis. The preview uses the loaded submissions and hard-copy marks. Reload after edits from another admin. Pending or conflicting records block the score export. The average includes zero marks for students who appeared and omits absences. Question accuracy includes skips in the denominator and excludes manual, bonus and dropped questions. A combined exam requires the existing combined publication flow. Treat downloaded CSV files as confidential.

Run node --test tests/*.test.mjs and the Python scripts under tests/browser with Playwright Chromium. Check admin controls and submission again on a separate test paper with the reconciled rules. Release outside active exams. Retain the previous site revision and rules together for rollback.
