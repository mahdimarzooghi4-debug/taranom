# TRN-TECH-314 — Single-repository member web hosting

## Scope

The API repository can now publish and serve the member web bundle from the same ASP.NET host that exposes the existing member API and optional BFF login endpoints. This removes the need for a separate frontend hosting repository. It does not configure an identity provider, public domain, secret, proxy, or production deployment.

## Build and publish

From the repository root, with Node.js 22 and .NET 10 installed:

```sh
dotnet publish src/Taranom.Appointments.Api/Taranom.Appointments.Api.csproj \
  --configuration Release \
  -p:PublishMemberWebAssets=true
```

The opt-in publish property runs `npm ci`, builds `apps/member-web`, then copies the generated `dist` files into the API publish output's `wwwroot`. Ordinary builds and publishes do not run the frontend build or copy web assets.

## Runtime

Set `Taranom:MemberWebHost:ServeStaticWeb=true` to serve `wwwroot/index.html` at `/` and static resources from the same origin. Startup fails if the setting is true but the published entrypoint is absent. The host applies a restrictive same-origin CSP, no-store caching for HTML, content-type and framing protections, and a short cache for static resources.

Serving static files is independent of enabling the OIDC BFF. The BFF remains disabled unless `Taranom:MemberWebHost:Enabled=true` and its provider settings are complete. When enabled, its CSRF/login routes are same-origin. The browser continues to fail closed without an existing bearer host or a confirmed BFF host.

## Limits

This is a build and runtime hosting capability only. TLS termination, explicit trusted-proxy configuration, domain/DNS, provider registration, protected secrets, member-subject mapping, persistence of data-protection keys, and deployment remain external setup. No merge or deployment is included.
