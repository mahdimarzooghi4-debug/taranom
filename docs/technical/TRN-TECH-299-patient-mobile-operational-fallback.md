# TRN-TECH-299 — Patient mobile operational fallback and connected account navigation (Sprint 277 candidate)

Parent 3251a15810043dc084154f4342b53d9389327ed6, PR #298; exact-parent CI full regression 14/14 and Figma integration 2/2 succeeded. Technical self-review COMMENTED #6283999168; not independent approval.

## Implementation
- Preserve all connected routes in main.tsx. Replace the remaining mobile design fallback with an explicit bounded route table, no synthetic clinical/financial/person records, no demo success, symptom input, unverified consent status or mutation. Unknown paths (including inherited object property names) fail closed; no URL identity/status/value is used and no API or browser-storage activity is introduced by this fallback.
- Records/prescription/history, credit/insurance/history, referrals, provider detail and AI guide show unavailable/unknown, not zero or an empty authoritative record. Guide accepts no health input, provides no clinical advice and does not invoke AI.
- Old request and invitation status routes provide explanatory links to existing authenticated appointment/group history and owner-draft flows. Neither path nor query string confirms a booking, invitation outcome, membership, payment or grant. No automatic redirect or forwarding of an untrusted selector.
- Privacy page explains approved TRN-BIZ-035/036 and payer boundary from TRN-BIZ-029; status unknown, no consent or revocation action. Keep consent management disabled in account; add a separate informational link. Add preparation receipt and privacy guidance destinations to the expanded account services menu; leave the aggregate unready service tiles disabled.
- Reuse the connected AppointmentPage RTL shell and existing local styles; mark records navigation current without changing existing active states. Retain the former preview source in Git history, not in operational routes. No claim of Figma visual parity.
- Browser scenarios cover all remaining legacy paths, forged parameters, unknown/prototype paths, no private API or storage activity, real destination session gate, and privacy/membership navigation. Existing catalog geometry and connected route tests remain; expanded account link count changes from 8 to 10.

## Boundaries
No new backend, official identity/membership, verified clinical relationship, actual record/insurance/credit/referral source, legal consent evidence, clinical access or AI execution. Android remains the offline preview build, not a connected native release. Exact-head CI and technical review pending. No merge, Stage, formal QA Gate, release or production.
