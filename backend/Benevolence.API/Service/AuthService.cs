using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Repository;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;

namespace Benevolence.API.Service;

public sealed record AuthTokenSettings(byte[] SigningKey, string Issuer, string Audience)
{
    public static readonly TimeSpan AccessLifetime = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan RefreshLifetime = TimeSpan.FromDays(30);
}

public interface IAuthService
{
    Task<TokenResponse?> LoginAsync(LoginRequest request, CancellationToken cancellationToken);
    Task<TokenResponse?> RefreshAsync(RefreshRequest request, CancellationToken cancellationToken);
    Task<bool> LogoutAsync(RefreshRequest request, CancellationToken cancellationToken);
    Task<CurrentEditorResponse?> GetCurrentEditorAsync(Guid editorId, CancellationToken cancellationToken);
}

public sealed class AuthService(
    IAuthRepository repository,
    IPasswordHasher<Editor> passwordHasher,
    AuthTokenSettings tokenSettings,
    TimeProvider timeProvider) : IAuthService
{
    private static readonly Editor DummyEditor = new()
    {
        Username = "invalid",
        Email = "invalid@example.invalid",
        PasswordHash = "unused",
    };
    private static readonly string DummyPasswordHash = new PasswordHasher<Editor>()
        .HashPassword(DummyEditor, "not-a-real-password");

    public async Task<TokenResponse?> LoginAsync(LoginRequest request, CancellationToken cancellationToken)
    {
        var identifier = request.UsernameOrEmail.Trim();
        if (identifier.Length == 0)
        {
            return null;
        }

        var matches = await repository.FindEditorsAsync(identifier, cancellationToken);
        if (matches.Count != 1)
        {
            passwordHasher.VerifyHashedPassword(DummyEditor, DummyPasswordHash, request.Password);
            return null;
        }

        var editor = matches[0];
        if (passwordHasher.VerifyHashedPassword(editor, editor.PasswordHash, request.Password) == PasswordVerificationResult.Failed)
        {
            return null;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var (rawToken, token) = CreateRefreshToken(editor.Id, Guid.CreateVersion7(), now);
        if (!await repository.CreateSessionAsync(editor.Id, editor.PasswordHash, token, cancellationToken))
        {
            return null;
        }

        return CreateTokenResponse(editor, rawToken, now);
    }

    public async Task<TokenResponse?> RefreshAsync(RefreshRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            return null;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var (rawSuccessor, successor) = CreateRefreshToken(Guid.Empty, Guid.Empty, now);
        var result = await repository.RotateAsync(Digest(request.RefreshToken), successor, now, cancellationToken);
        if (result.Status != RefreshRotationStatus.Succeeded || result.Editor is null)
        {
            return null;
        }

        successor.EditorId = result.Editor.Id;
        return CreateTokenResponse(result.Editor, rawSuccessor, now);
    }

    public Task<bool> LogoutAsync(RefreshRequest request, CancellationToken cancellationToken) =>
        repository.RevokeFamilyAsync(
            Digest(request.RefreshToken),
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);

    public async Task<CurrentEditorResponse?> GetCurrentEditorAsync(Guid editorId, CancellationToken cancellationToken)
    {
        var editor = await repository.GetEditorAsync(editorId, cancellationToken);
        return editor is null
            ? null
            : new CurrentEditorResponse(editor.Id, editor.Username, editor.Email, editor.Language);
    }

    internal TokenResponse CreateTokenResponse(Editor editor, string refreshToken, DateTime nowUtc)
    {
        var expiresAt = nowUtc.Add(AuthTokenSettings.AccessLifetime);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, editor.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.UniqueName, editor.Username),
        };
        var token = new JwtSecurityToken(
            issuer: tokenSettings.Issuer,
            audience: tokenSettings.Audience,
            claims: claims,
            notBefore: nowUtc,
            expires: expiresAt,
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(tokenSettings.SigningKey),
                SecurityAlgorithms.HmacSha256));

        return new TokenResponse(new JwtSecurityTokenHandler().WriteToken(token), refreshToken, expiresAt);
    }

    private static (string RawToken, RefreshToken Token) CreateRefreshToken(Guid editorId, Guid familyId, DateTime nowUtc)
    {
        var rawToken = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(64));
        var tokenId = Guid.CreateVersion7();
        return (rawToken, new RefreshToken
        {
            Id = tokenId,
            EditorId = editorId,
            FamilyId = familyId == Guid.Empty ? tokenId : familyId,
            TokenDigest = Digest(rawToken),
            CreatedAtUtc = nowUtc,
            ExpiresAtUtc = nowUtc.Add(AuthTokenSettings.RefreshLifetime),
        });
    }

    internal static string Digest(string token) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
}
