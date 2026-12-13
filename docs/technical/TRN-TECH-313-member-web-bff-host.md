# TRN-TECH-313 — Same-origin member web sign-in host

## Purpose

This adds an optional OIDC code-flow host to the existing Taranom API repository. It provides the member web app a server-managed session cookie when a separate hosting repository is unavailable. It does not create identity proofing, membership approval, panel grants, clinical authority, payment access, or production readiness.

## Security boundary

- Disabled unless `Taranom:MemberWebHost:Enabled=true`.
- Enabling requires explicit HTTPS authority, exact trusted issuer, public HTTPS origin, client ID, and client secret. No provider, origin, or secret is hard-coded.
- Uses OIDC authorization code flow with PKCE and stores no access or refresh token for the browser.
- Session cookie is Secure, HttpOnly, SameSite=Lax, host-only, non-sliding, and limited to 24 hours.
- Unsafe same-origin cookie requests require an ASP.NET antiforgery token in `X-Taranom-CSRF`. Bearer requests keep their existing stateless behavior.
- Cookie authentication alone does not grant panel capabilities; server-owned access evidence and deny-by-default policies remain authoritative.
- Login accepts only a local return path. Logout clears the local cookie; it does not sign out the identity provider.

## Configuration before use

Supply these values through protected deployment configuration, never in source control:

| Key | Required value |
|---|---|
| `Taranom:MemberWebHost:Enabled` | `true` only after host/provider review |
| `Taranom:MemberWebHost:Authority` | HTTPS OIDC discovery authority |
| `Taranom:MemberWebHost:TrustedIssuer` | Exact HTTPS issuer |
| `Taranom:MemberWebHost:PublicOrigin` | Public HTTPS origin with no path |
| `Taranom:MemberWebHost:ClientId` | Confidential web client ID |
| `Taranom:MemberWebHost:ClientSecret` | Managed secret-store value |
| `Taranom:MemberWebHost:SessionHours` | Integer 1–24; default 8 |

The API's existing `Taranom:Authentication:Oidc` settings must also be configured, and their `TrustedIssuer` must match this host's issuer. Register exactly `{PublicOrigin}/signin-oidc` with the identity provider. Serve the member bundle and API on the same origin and terminate TLS correctly. If TLS terminates upstream, configure forwarded headers only for explicitly trusted proxy addresses.

## Browser integration

The member API module probes `/member/auth/csrf` and advertises cookie-session mode only after receiving a valid response. It exposes no token. The API client preserves bearer mode; without a bridge or bearer token it fails closed without issuing an API request.

## Status

This is an integration scaffold, not an enabled identity deployment. No credentials, identity-provider registration, proxy trust list, member-subject mapping, or production host was supplied. No merge or deployment is included.
