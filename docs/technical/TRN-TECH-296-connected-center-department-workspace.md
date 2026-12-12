# TRN-TECH-296 — Connected center department and affiliation workspace (Sprint 274 candidate)

Parent a7c0ae9705a023831409de1f8f993122f7ca9c28, PR #298; full regression 14/14 and focused Figma 2/2 succeeded. Technical self-review of Sprint 273 COMMENTED #6283430187; not independent approval.

## Implementation
- /center-portal/departments is an additional navigation entry in the existing center panel, not a network or separate center hierarchy. Reuse existing RTL shell and directory styles. This is a technical layout addition, not verified Figma pixel parity.
- Discover only current CenterRosterManage scopes from the existing endpoint. Ignore URL scope hints; explicit selection when multiple scopes exist. The selected center's component is keyed by scope; abort obsolete requests and clear state on scope change/reload.
- Use only existing TRN-TECH-295 read/write routes for department declarations and physician affiliations; doctor options come from existing scoped doctor drafts. New departments receive a client-generated opaque UUID. Rename pins the current revision. Read-only lists have explicit continuation; validate center/doctor binding, marker, revision, page size, cursor and duplicates for the department responses. New association requires a loaded department and no existing association after all affiliation pages have been read; existing associations use their stored revision. Backend remains authoritative for existence, conflicts and authorization.
- Mutations are explicit PUTs, not automatic; generate one request UUID per action, check exact receipt revision and marker, then read the current projection. Never automatically repeat an uncertain mutation. If a scope switches or the page is left while a write is pending, the write may have committed; fresh reads and server-side version guards remain authoritative. On failure, clear scoped content and block writes until reread. No browser storage.
- Browser scenarios use intercepted API responses to verify creation, rename, assign, end, reread, owner scope, malformed/denied read, uncertain write, no storage and no automatic repeat. Existing backend HTTP/PostgreSQL contract tests remain unchanged.

## Exclusions
No real physician identity, verified professional relationship, licensing, publication, patient booking eligibility, role/grant changes, clinical access, payment or actual production integration. Exact-head CI and review pending. No merge, Stage, formal QA Gate, Release or Production.
