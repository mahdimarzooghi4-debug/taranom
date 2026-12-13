# TRN-TECH-311 — Member session recovery through the host bridge

- **Recorded:** 2026-12-11
- **Status:** development candidate; no production authentication or release approval.
- **Scope:** member-web recovery when the host cannot provide a token or the API rejects the current bearer token.
- **Related:** TRN-TECH-012 (member session and governed read boundary), TRN-TECH-255 (OIDC API token validation), TRN-TECH-293/294 (membership preparation).

## Implemented behavior

The member-web API client continues to obtain its access token from the host-owned `window.taranomSession.getAccessToken()` bridge and sends it only in an Authorization header. Requests use `credentials: omit`, `cache: no-store`, and `redirect: error`.

When token acquisition fails, returns an empty value, or the API returns 401, the client raises the existing typed 401 error and emits `taranom:session-required`. The app shows a non-blocking recovery notice. It does not retry the original request automatically; this avoids replaying mutations whose result may be uncertain.

The optional host method `beginSignIn()` lets the host start its existing approved sign-in flow. The member app does not collect credentials, parse provider responses, store access or refresh tokens, or assert that sign-in established identity proofing, membership, payment, or activation. If the host method is absent, the page reports that the host connection is unavailable.

A 403 remains an authorization denial and does not trigger sign-in. A 409 remains a stale or conflicting state; the client does not retry it.

## Host contract

The host integration may expose:

```ts
interface TaranomSessionBridge {
  getAccessToken(): Promise<string> | string;
  beginSignIn?(): Promise<void> | void;
}
```

The host owns the actual OIDC issuer, client configuration, token lifetime, refresh/revocation, redirects, and logout/session termination. The API remains responsible for validating issuer, audience, signature, and token lifetime, then resolving the authenticated subject under its server-side policy. A login session is not an identity-proofing result or membership activation event.

## Remaining integration work

The current repository contains the member-web client and API hosts, but no concrete browser session host that implements `beginSignIn`. Until that host bridge is wired and its reviewed security contract is verified, this feature is recovery UX only; it does not establish a real member session.

The existing TRN-TECH-012 admission requirements remain applicable to any real member-data integration, including subject/member/tenant binding, revocation, audit, privacy, and exact-head security evidence. Synthetic and disconnected paths must not be reported as real identity or release readiness.

## Change and CI record

- Session recovery client and host hook: commit `21848792caf5e490835933967d9bd04eb1d1576c`.
- Non-blocking notice and fail-closed token check correction: commit `922620203f9354cac30cc51740f24630ecd653c7`.
- Mainline full regression: [run 48780098046](https://github.com/mahdimarzooghi4-debug/taranom/actions/runs/48780098046) — passed.
- Figma appointment integration: [run 48780097821](https://github.com/mahdimarzooghi4-debug/taranom/actions/runs/48780097821) — passed.

This record does not authorize PR merge, Stage, formal QA admission, Release, or Production.
