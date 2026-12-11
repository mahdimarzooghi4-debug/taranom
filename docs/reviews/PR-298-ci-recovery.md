# PR #298 — CI recovery

Failed exact head 7a3ffacd22c077688007dd69ac5226dbb4f86760; runs 48572294955 and 48572304219. Both backend failures are NU1903 for transitive Microsoft.Bcl.Cryptography 10.0.2 (GHSA-jhxf-6qff-p2jg). Pin the patched 10.0.16 directly in the panel access project; retain warnings as errors. Five browser jobs fail during Chromium installation on ubuntu-latest resolving to Ubuntu 26.04, so pin those jobs to GitHub-hosted Ubuntu 24.04 and allow exactly that hosted label in the existing static guard, with positive and negative tests. No test removal or bypass. Other jobs and SDK pin unchanged; SDK/runtime patch review remains separate (the advisory also covers runtime components). No feature work or release. Combined exact-head CI must succeed before continuing.

Advisory: https://github.com/advisories/GHSA-jhxf-6qff-p2jg

## Follow-up: deterministic appointment browser clock

Exact head 86afcfa0989599351ecdf1e82ffad1aca44c76c5 passed backend-postgres-contracts and 13/14 mainline jobs. Both browser suites failed the same test (119 and 216 other browser tests passed respectively): the fixed 2026-11-20 booked fixture is in the past relative to the 2026-12-10 runner clock. Pin only that test's browser Date to 2026-11-19 via Playwright setFixedTime before navigation. Keep actual future/past filtering, cancel confirmation, API call assertions and browser storage checks unchanged. No production code change; no test removed. New exact-head CI required.
