# TRN-TECH-297 — Center appointment workspace consistency and explicit intervals (Sprint 275 candidate)

Parent 65240d110053c9413361a110be2107e76c0bb7b6, PR #298; exact-parent CI 14/14 full regression and 2/2 Figma succeeded; technical self-review COMMENTED #6283613054, not independent human approval.

## Scope
TRN-TECH-256/260/269 remain authoritative. Existing center-only schedule, booking read and internal slot-definition APIs are unchanged. No verified doctor registry, patient publication or new booking permission is introduced.

- Validate current appointment-scope response; filter for CenterAppointmentsManage; require explicit center choice if several scopes exist. URL scope hints do not authorize any read. Key the workspace by selected center and refresh; abort previous reads, clear scoped records during reload and on errors. No counts or empty schedule claims while the read is unavailable.
- The two existing reads must carry the same schedule revision. Validate envelope/row center binding, row revisions, date instants, enum vocabulary (actual numeric .NET enums and supported string equivalents), and unique record references. Never select max revision across inconsistent reads.
- Require explicit start and end, with strict ISO UTC date/time conversion independent of browser timezone. No fixed 30-minute default; reject invalid or reversed intervals. This is a technical input choice, not a new business scheduling rule. Render schedule timestamps in Asia/Tehran; a localized Tehran-time input remains a usability follow-up.
- Send one explicit command with current observed revision and fresh UUIDs. Verify Applied receipt revision, exact slot/doctor/center/time binding, Open state and null booking, then reread. Do not retry a failed or uncertain command automatically; reread before further writes. Navigation during an in-flight command can still leave a committed write; backend revision/overlap protections and fresh reads remain authoritative.
- Browser tests exercise actual DTO shape, numeric enums, caller-chosen interval, invalid interval, coherent read, foreign-row rejection, permission denial, malformed receipt, multiple authorized scopes, obsolete reads and no browser storage. The existing browser test is retained with fixture fields matching the real API. These intercepted tests are not a live production integration.

Exact-head CI and technical review pending. No new backend authority or runtime mutation semantics, verified doctor qualification, provider publication, actual payment, Stage, formal QA Gate, release or production. Keep PR Draft/Open.
