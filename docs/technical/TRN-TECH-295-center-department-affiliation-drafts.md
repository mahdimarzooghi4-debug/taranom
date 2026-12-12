# TRN-TECH-295 — Center department and doctor affiliation draft foundation (Sprint 273 candidate)

Parent edd362df83df03d3aa4bf8a26447ca4a4369cd7a, PR #298; 14/14 full regression and 2/2 Figma integration succeeded. Technical self-review COMMENTED #6283009638; not independent approval.

## Business scope
TRN-BIZ-053/054/055 establish one clinical center with multiple departments, managed within that center by its authorized staff, and independent doctor identity. The real qualification, license, medical access, invitation acceptance, appointment eligibility, and publication contracts remain open. This package implements private declarations only, consistent with TRN-TECH-277.

## API and storage
- GET /api/v1/centers/{centerRef}/department-drafts and PUT /department-drafts/{departmentRef}: define or rename a private department draft.
- GET /api/v1/centers/{centerRef}/doctor-drafts/{doctorRef}/department-drafts and PUT /doctor-drafts/{doctorRef}/department-drafts/{departmentRef}: record or end a draft association, with an explicit assigned boolean. Both referenced drafts must already exist in the exact center for a write. No doctor identity or access-grant changes. GET lists current declared relationships, including ended ones; an empty list does not establish doctor existence.
- All routes require the existing CenterRosterManage exact-scope capability. Writes recheck the canonical center and current grant inside the transaction with row locks. The same per-center advisory lock as the doctor directory draft writer serializes revisions and relationship checks.
- Append-only PostgreSQL events hold exact target, revision, actor, request UUID, fingerprint and server timestamp. UPDATE, DELETE and TRUNCATE are rejected. Same actor/center/UUID and payload replays its original revision; changed payload or stale revision conflicts. Explicit assignment change only; ending a nonexistent relation or repeating the current state with a new request is rejected. This is a technical draft history, not an official employment or clinical relationship.
- GET projects the latest event per department with 25+1 keyset pagination, strict optional after selector and no-store response. All records retain UNVERIFIED_DRAFT.
- HTTP/PostgreSQL tests cover owner scope, deny/invalid inputs, existence, assignment and ending, immutable history, replay, stale revision, revocation, concurrency and pagination. Both new test classes (including the Sprint 272 membership receipt class) are explicitly added to the focused Figma backend workflow. The full regression already runs the entire governance test project.
- Frontend connection is a separate follow-up; no claim that the department UI is live. No new real healthcare data, verification, publication, authorization, finance, or release.

Exact-head CI and technical review remain required. Keep PR Draft/Open; no merge, Stage, formal QA Gate, Release or Production.

## CI recovery — canonical test fixture

Exact head dea4078752e1187b29f85c2b314ab1d61f6aa179 failed two new department HTTP tests in both runs 48582996971 and 48582997013. Existing AppointmentApiFixture.GrantAsync seeds a canonical test center only for scope references beginning with `center`; the three new fixture references incorrectly began with `department`. The central authorization source correctly returned 403 for unregistered centers. Use `center-department-*` fixture references, assert authorized read and separately assert an orphan grant without a canonical center remains denied. No runtime policy, database schema, or production code change; retain all existing assertions. Re-run both exact-head workflows before any frontend integration.
