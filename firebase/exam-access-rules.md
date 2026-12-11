# Per-student access for Spark exams

Merge this helper into the deployed Firestore rules inside
`match /databases/{database}/documents`. The assignment document is also
used by the admin and student UIs. Existing assignments default to allowed.

```firebase
function examAccessAllowed(testId) {
  return request.auth != null
    && request.auth.token.email is string
    && exists(/databases/$(database)/documents/sparkCatalog/$(request.auth.token.email.lower())/tests/$(testId))
    && get(/databases/$(database)/documents/sparkCatalog/$(request.auth.token.email.lower())/tests/$(testId)).data.get('examBlocked', false) == false;
}
```

Add `&& examAccessAllowed(testId)` to the existing student permission
conditions for the following operations. Preserve the existing ownership,
password, time-window and single-attempt checks, plus separate admin grants.

| Student operation | Existing document path under sparkTests/{testId} |
| --- | --- |
| Read password metadata | keys/{key} |
| Read live paper or PDF chunks | paper/{part} |
| Create an attempt or submit/update it | attempts/{uid} |
| Create/update uploaded answer parts | attempts/{uid}/answerCopy/{part} |

Keep previously authorized post-result review reads separate from live paper
access. Students must retain read access to their own assignment so the
blocked message can be displayed. Only admins may create/delete assignments
or set/change examBlocked. If students can already update unrelated
assignment fields, constrain their allowed changed fields with a whitelist.

Firestore grants access when any matching allow expression succeeds.
Apply the condition to every grant that could independently allow these
student operations, including wildcard grants. An additional restrictive
match alongside unchanged permissive grants does not enforce a block.

Verify with test accounts before merging the UI. With one student blocked
for paper A, live question/key reads, attempt creation, submission and
answer-part writes must be denied. Another student assigned to A and the
same student assigned to B must retain their original access. Unblocking A
must restore access only for the remainder of the original exam window.
