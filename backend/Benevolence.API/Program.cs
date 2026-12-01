using System.Security.Cryptography;
using System.Net.Mail;
using System.Threading.RateLimiting;
using Benevolence.API.Service;
using Benevolence.Shared.Data;
using Benevolence.Shared.Integrations;
using Benevolence.Shared.Models;
using Benevolence.Shared.Repository;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "Missing required configuration: ConnectionStrings:DefaultConnection.");
}

NpgsqlConnectionStringBuilder connection;
try
{
    connection = new NpgsqlConnectionStringBuilder(connectionString);
}
catch (ArgumentException)
{
    throw new InvalidOperationException(
        "ConnectionStrings:DefaultConnection is not a valid Npgsql connection string.");
}

var runtimeUsername = builder.Configuration["Database:RuntimeUsername"];
if (string.IsNullOrWhiteSpace(runtimeUsername))
{
    throw new InvalidOperationException("Missing required configuration: Database:RuntimeUsername.");
}

if (string.Equals(connection.Username, "benevolence_owner", StringComparison.Ordinal) ||
    !string.Equals(connection.Username, runtimeUsername, StringComparison.Ordinal))
{
    throw new InvalidOperationException(
        "ConnectionStrings:DefaultConnection must use the configured runtime application role.");
}

var allowedOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>()?
    .Select(origin => origin.TrimEnd('/'))
    .Where(origin => origin.Length > 0)
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray() ?? [];

if (allowedOrigins.Length == 0 || allowedOrigins.Any(origin =>
        !Uri.TryCreate(origin, UriKind.Absolute, out var uri) ||
        (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
        uri.GetLeftPart(UriPartial.Authority) != origin))
{
    throw new InvalidOperationException(
        "Cors:AllowedOrigins must contain explicit HTTP(S) browser origins without paths or wildcards.");
}

var r2Settings = new R2Settings(
    builder.Configuration["R2:ServiceUrl"] ?? string.Empty,
    builder.Configuration["R2:AccessKeyId"] ?? string.Empty,
    builder.Configuration["R2:SecretAccessKey"] ?? string.Empty,
    builder.Configuration["R2:Bucket"] ?? string.Empty,
    builder.Configuration["R2:PublicBaseUrl"] ?? string.Empty);
if (r2Settings.Bucket != "benevolence-backdrops" ||
    !Uri.TryCreate(r2Settings.PublicBaseUrl, UriKind.Absolute, out var publicBaseUrl) ||
    publicBaseUrl.Scheme != Uri.UriSchemeHttps || publicBaseUrl.AbsolutePath != "/")
{
    throw new InvalidOperationException(
        "R2:Bucket must be benevolence-backdrops and R2:PublicBaseUrl must be an HTTPS origin.");
}

var brevoSettings = new BrevoSettings(
    builder.Configuration["Brevo:ApiKey"] ?? string.Empty,
    builder.Configuration["Brevo:FromEmail"] ?? string.Empty,
    builder.Configuration["Brevo:FromName"] ?? string.Empty);
if (string.IsNullOrWhiteSpace(brevoSettings.ApiKey) ||
    !MailAddress.TryCreate(brevoSettings.FromEmail, out _) ||
    string.IsNullOrWhiteSpace(brevoSettings.FromName))
{
    throw new InvalidOperationException(
        "Brevo:ApiKey, a valid Brevo:FromEmail, and Brevo:FromName are required.");
}

var selectionSettings = new SelectionSettings(
    SelectionCapacity("ReligiousRecentsCapacity"),
    SelectionCapacity("UniversalRecentsCapacity"),
    SelectionCapacity("EverydayRecentsCapacity"));

int SelectionCapacity(string key)
{
    if (!int.TryParse(builder.Configuration[$"Selection:{key}"], out var capacity) || capacity is < 1 or > 1000)
        throw new InvalidOperationException($"Selection:{key} must be an integer from 1 through 1000.");
    return capacity;
}

var portValue = Environment.GetEnvironmentVariable("PORT") ?? "8080";
if (!int.TryParse(portValue, out var port) || port is < 1 or > 65535)
{
    throw new InvalidOperationException("PORT must be an integer from 1 through 65535.");
}

builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var jwtKeyValue = builder.Configuration["Jwt:Key"];
var jwtIssuer = builder.Configuration["Jwt:Issuer"];
var jwtAudience = builder.Configuration["Jwt:Audience"];
byte[] jwtKey;
try
{
    jwtKey = Convert.FromBase64String(jwtKeyValue ?? string.Empty);
}
catch (FormatException)
{
    throw new InvalidOperationException("Jwt:Key must be a base64-encoded signing key.");
}

if (jwtKey.Length < 32 || string.IsNullOrWhiteSpace(jwtIssuer) || string.IsNullOrWhiteSpace(jwtAudience))
{
    CryptographicOperations.ZeroMemory(jwtKey);
    throw new InvalidOperationException(
        "Jwt:Key (at least 32 decoded bytes), Jwt:Issuer, and Jwt:Audience are required.");
}

builder.Services.AddDbContext<BenevolenceContext>(options =>
    options.UseNpgsql(connectionString, npgsql => npgsql.EnableRetryOnFailure(
        maxRetryCount: 3,
        maxRetryDelay: TimeSpan.FromSeconds(5),
        errorCodesToAdd: null)));
builder.Services.AddScoped<IPublicContentRepository, PublicContentRepository>();
builder.Services.AddScoped<IPublicContentService, PublicContentService>();
builder.Services.AddScoped<IConsumerRepository, ConsumerRepository>();
builder.Services.AddScoped<IConsumerService, ConsumerService>();
builder.Services.AddScoped<IAuthRepository, AuthRepository>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IAuthorRepository, AuthorRepository>();
builder.Services.AddScoped<IAuthorService, AuthorService>();
builder.Services.AddScoped<IWisdomRepository, WisdomRepository>();
builder.Services.AddScoped<IWisdomService, WisdomService>();
builder.Services.AddScoped<ISubmissionRepository, SubmissionRepository>();
builder.Services.AddScoped<ISubmissionService, SubmissionService>();
builder.Services.AddScoped<IPasswordHasher<Editor>, PasswordHasher<Editor>>();
builder.Services.AddSingleton(r2Settings);
builder.Services.AddSingleton<IR2Handler, R2Handler>();
builder.Services.AddSingleton(new AuthTokenSettings(jwtKey, jwtIssuer, jwtAudience));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(selectionSettings);
builder.Services.AddSingleton(brevoSettings);
builder.Services.AddHttpClient<IEmailSender, BrevoEmailSender>(client =>
{
    client.BaseAddress = new Uri("https://api.brevo.com/");
    client.Timeout = TimeSpan.FromSeconds(15);
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(jwtKey),
            ValidateIssuer = true,
            ValidIssuer = jwtIssuer,
            ValidateAudience = true,
            ValidAudience = jwtAudience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero,
        };
    });
builder.Services.AddAuthorization(options => options.FallbackPolicy = new AuthorizationPolicyBuilder()
    .RequireAuthenticatedUser()
    .Build());
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("login", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(5),
            QueueLimit = 0,
        }));
    options.AddPolicy("refresh", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 30,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    options.AddPolicy("consumer", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 60,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    options.AddPolicy("submission", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(10),
            QueueLimit = 0,
        }));
});

builder.Services.AddCors(options => options.AddPolicy("Frontend", policy => policy
    .WithOrigins(allowedOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()));
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();
builder.Services.AddControllers();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/auth"))
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.Pragma = "no-cache";
        context.Response.Headers.Expires = "0";
    }

    await next();
});
app.UseRouting();
app.UseCors("Frontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapHealthChecks("/health/live").AllowAnonymous();
app.MapControllers();

app.Run();

public partial class Program;
