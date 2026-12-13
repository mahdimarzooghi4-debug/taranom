# TRN-TECH-298 — Connected patient web overview and owner invitation read (Sprint 276 candidate)

Parent 6e59eb888c7074969a582139c4c7ef9a2e58c33b, PR #298; full regression 14/14 and Figma integration 2/2 succeeded. Technical self-review COMMENTED #6283779278; not independent approval.

## Implementation
- /patient-portal overview reads the existing authenticated self-profile, appointments and notifications APIs. Counts and next booking derive only from returned data. No query-supplied identity. Refresh clears old data; abort obsolete requests; 401 from any read invalidates the entire overview; other individual failures remain unknown, not zero. Date display Asia/Tehran. Identity is self-declared, not official membership.
- /patient-portal/family reads the existing owner invitation drafts with keyset pagination. It shows draft/archive and latest invitation state only. Explicit links to existing connected group management, add draft and invitation activity routes; no new API or mutations. Accepted invitation is not membership, consent to health access or payer authority. Clear old data on refresh, pagination and denial.
- Remove hardcoded identity, unread badge, balances, prescriptions, physician names, treatment and referral examples from the web portal shell and all previously sample web routes. Records/prescriptions, credit and referrals show explicit unknown/unavailable, not fictitious empty records or a zero balance. Direct prescriptions path resolves to its own tab.
- Existing appointment and account screens remain connected without additional shell fetches. Browser tests exercise the owner overview, partial failure, session denial, family pagination and removal of sample health/financial data. Existing mobile flows remain unchanged in this increment; no claim that all mobile preview paths are now safe operational views.

## Boundaries
TRN-BIZ-024/029/035/036 and existing approved scope restrictions remain intact. No new clinical data, financial amounts, payer assignments, publication, health access, consent, actual insurance/referral/credit integration or official membership. Existing API contracts unchanged. No Figma pixel-parity claim; layout reuses existing portal classes. Exact-head CI and technical review pending. No merge, Stage, formal QA Gate, release or production.
