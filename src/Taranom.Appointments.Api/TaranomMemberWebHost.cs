using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;

namespace Taranom.Appointments.Api;

public static class TaranomMemberWebHost
{
    public const string ConfigurationSection = "Taranom:MemberWebHost";
    public const string CookieScheme = "taranom.member-cookie";
    public const string OidcScheme = "taranom.member-oidc";
    public const string SelectorScheme = "taranom.member-web-or-bearer";
    public const string SessionCookie = "__Host-Taranom.Session";
    private const string CsrfCookie = "__Host-Taranom.AntiForgery";

    /// <summary>Registers a disabled-by-default same-origin OIDC BFF host.</summary>
    public static bool AddTaranomMemberWebHost(
        this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);
        var settings = configuration.GetSection(ConfigurationSection)
            .Get<TaranomMemberWebHostSettings>() ?? new TaranomMemberWebHostSettings();
        if (!settings.Enabled && !settings.ServeStaticWeb) return false;
        if (settings.Enabled) Validate(settings);
        services.AddSingleton(settings);
        if (!settings.Enabled) return false;
        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-Taranom-CSRF";
            options.Cookie.Name = CsrfCookie;
            options.Cookie.HttpOnly = true;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.Path = "/";
        });
        services.AddAuthentication(options =>
        {
            options.DefaultScheme = SelectorScheme;
            options.DefaultAuthenticateScheme = SelectorScheme;
            options.DefaultChallengeScheme = SelectorScheme;
        })
        .AddPolicyScheme(SelectorScheme, "Taranom member cookie or API bearer", options =>
        {
            options.ForwardDefaultSelector = context =>
            {
                var authorization = context.Request.Headers["Authorization"].ToString();
                if (authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    return JwtBearerDefaults.AuthenticationScheme;
                return context.Request.Cookies.ContainsKey(SessionCookie)
                    ? CookieScheme
                    : JwtBearerDefaults.AuthenticationScheme;
            };
        })
        .AddCookie(CookieScheme, options =>
        {
            options.Cookie.Name = SessionCookie;
            options.Cookie.HttpOnly = true;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.Path = "/";
            options.ExpireTimeSpan = TimeSpan.FromHours(settings.SessionHours);
            options.SlidingExpiration = false;
            options.Events.OnRedirectToLogin = context =>
            {
                if (context.Request.Path.StartsWithSegments("/api") ||
                    context.Request.Path.StartsWithSegments("/member/auth"))
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
                }
                context.Response.Redirect(context.RedirectUri);
                return Task.CompletedTask;
            };
        })
        .AddOpenIdConnect(OidcScheme, options =>
        {
            options.Authority = settings.Authority;
            options.ClientId = settings.ClientId;
            options.ClientSecret = settings.ClientSecret;
            options.SignInScheme = CookieScheme;
            options.CallbackPath = "/signin-oidc";
            options.ResponseType = "code";
            options.ResponseMode = "query";
            options.UsePkce = true;
            options.RequireHttpsMetadata = true;
            options.MapInboundClaims = false;
            options.SaveTokens = false;
            options.GetClaimsFromUserInfoEndpoint = false;
            options.Scope.Clear();
            options.Scope.Add("openid");
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = settings.TrustedIssuer,
                ValidateAudience = true,
                ValidAudience = settings.ClientId,
                ValidateLifetime = true,
                RequireExpirationTime = true,
                RequireSignedTokens = true,
                ValidateIssuerSigningKey = true,
                NameClaimType = "sub"
            };
            options.Events.OnRedirectToIdentityProvider = context =>
            {
                context.ProtocolMessage.RedirectUri =
                    settings.PublicOrigin.TrimEnd('/') + options.CallbackPath;
                return Task.CompletedTask;
            };
            options.Events.OnTokenValidated = context =>
            {
                var issuer = context.SecurityToken.Issuer;
                var subject = context.Principal?.FindFirst("sub")?.Value;
                if (!string.Equals(issuer, settings.TrustedIssuer, StringComparison.Ordinal) ||
                    string.IsNullOrWhiteSpace(subject) || subject.Length > 256 ||
                    subject.Any(char.IsControl))
                {
                    context.Fail("Trusted issuer and stable subject are required.");
                    return Task.CompletedTask;
                }
                var identity = context.Principal?.Identities.FirstOrDefault();
                if (identity is null)
                {
                    context.Fail("Validated identity is missing.");
                    return Task.CompletedTask;
                }
                if (!identity.HasClaim(claim => claim.Type == "iss"))
                    identity.AddClaim(new Claim("iss", issuer));
                return Task.CompletedTask;
            };
        });
        return true;
    }

    public static IApplicationBuilder UseTaranomMemberWebHost(
        this IApplicationBuilder app, bool enabled)
    {
        if (!enabled) return app;
        app.Use(async (context, next) =>
        {
            var authorization = context.Request.Headers["Authorization"].ToString();
            var hasBearer = authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase);
            var method = context.Request.Method;
            var unsafeMethod = method is not ("GET" or "HEAD" or "OPTIONS" or "TRACE");
            if (unsafeMethod && !hasBearer &&
                context.Request.Cookies.ContainsKey(SessionCookie))
            {
                try
                {
                    await context.RequestServices.GetRequiredService<IAntiforgery>()
                        .ValidateRequestAsync(context);
                }
                catch (AntiforgeryValidationException)
                {
                    context.Response.StatusCode = StatusCodes.Status400BadRequest;
                    await context.Response.WriteAsJsonAsync(new { error = "csrf_validation_failed" });
                    return;
                }
            }
            await next();
        });
        return app;
    }

    public static IApplicationBuilder UseTaranomMemberStaticWeb(
        this IApplicationBuilder app)
    {
        var settings = app.ApplicationServices.GetService<TaranomMemberWebHostSettings>();
        if (settings?.ServeStaticWeb != true) return app;
        var webRoot = app.ApplicationServices.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>().WebRootPath;
        if (string.IsNullOrWhiteSpace(webRoot) ||
            !File.Exists(Path.Combine(webRoot, "index.html")))
            throw new InvalidOperationException(
                "Taranom:MemberWebHost:ServeStaticWeb is enabled but wwwroot/index.html is missing. Publish with PublishMemberWebAssets=true.");

        app.Use(async (context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                context.Response.Headers["Content-Security-Policy"] =
                    "default-src 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'none'; media-src 'none'";
                context.Response.Headers["X-Content-Type-Options"] = "nosniff";
                context.Response.Headers["X-Frame-Options"] = "DENY";
                context.Response.Headers["Referrer-Policy"] = "no-referrer";
                context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
                if (context.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true)
                    context.Response.Headers["Cache-Control"] = "no-store";
                return Task.CompletedTask;
            });
            await next();
        });
        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions
        {
            OnPrepareResponse = context =>
            {
                if (string.Equals(Path.GetExtension(context.File.Name), ".html", StringComparison.OrdinalIgnoreCase))
                    context.Context.Response.Headers["Cache-Control"] = "no-store";
                else
                    context.Context.Response.Headers["Cache-Control"] = "public,max-age=3600";
            }
        });
        return app;
    }

    public static IEndpointRouteBuilder MapTaranomMemberWebHost(
        this IEndpointRouteBuilder endpoints)
    {
        var settings = endpoints.ServiceProvider.GetService<TaranomMemberWebHostSettings>();
        if (settings is null || !settings.Enabled)
            return endpoints;
        endpoints.MapGet("/member/auth/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            context.Response.Headers["Cache-Control"] = "no-store";
            context.Response.Headers["Pragma"] = "no-cache";
            var tokens = antiforgery.GetAndStoreTokens(context);
            return Results.Ok(new { requestToken = tokens.RequestToken });
        }).AllowAnonymous();
        endpoints.MapGet("/member/auth/login", (HttpContext context) =>
        {
            var returnUrl = context.Request.Query["returnUrl"].ToString();
            if (!IsLocalReturnPath(returnUrl))
                return Results.BadRequest(new { error = "invalid_return_path" });
            return Results.Challenge(
                new AuthenticationProperties { RedirectUri = returnUrl }, [OidcScheme]);
        }).AllowAnonymous();
        endpoints.MapPost("/member/auth/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync(CookieScheme);
            return Results.NoContent();
        }).RequireAuthorization();
        return endpoints;
    }

    private static bool IsLocalReturnPath(string value) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= 2048 &&
        value.StartsWith("/", StringComparison.Ordinal) &&
        !value.StartsWith("//", StringComparison.Ordinal) &&
        !value.StartsWith("/\\", StringComparison.Ordinal) &&
        !value.Any(char.IsControl);

    private static void Validate(TaranomMemberWebHostSettings settings)
    {
        if (!IsHttpsUri(settings.Authority) || !IsHttpsUri(settings.TrustedIssuer) ||
            !IsPublicOrigin(settings.PublicOrigin) ||
            string.IsNullOrWhiteSpace(settings.ClientId) || settings.ClientId.Length > 256 ||
            settings.ClientId.Any(char.IsControl) ||
            string.IsNullOrWhiteSpace(settings.ClientSecret) || settings.ClientSecret.Length > 2048 ||
            settings.ClientSecret.Any(char.IsControl) || settings.SessionHours is < 1 or > 24)
            throw new InvalidOperationException(
                $"{ConfigurationSection} is enabled but issuer, public origin, client credentials, or session duration is invalid.");
    }

    private static bool IsHttpsUri(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && !string.IsNullOrWhiteSpace(uri.Host) &&
        string.IsNullOrEmpty(uri.UserInfo) && string.IsNullOrEmpty(uri.Query) &&
        string.IsNullOrEmpty(uri.Fragment);

    private static bool IsPublicOrigin(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && !string.IsNullOrWhiteSpace(uri.Host) &&
        string.IsNullOrEmpty(uri.UserInfo) && uri.AbsolutePath == "/" &&
        string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment);
}

public sealed class TaranomMemberWebHostSettings
{
    public bool Enabled { get; set; }
    public bool ServeStaticWeb { get; set; }
    public string Authority { get; set; } = "";
    public string TrustedIssuer { get; set; } = "";
    public string PublicOrigin { get; set; } = "";
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    public int SessionHours { get; set; } = 8;
}
