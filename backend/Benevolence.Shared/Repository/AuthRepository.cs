using System.Data;
using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Benevolence.Shared.Repository;

public enum RefreshRotationStatus
{
    Succeeded,
    Rejected,
    Reused,
}

public sealed record RefreshRotationResult(RefreshRotationStatus Status, Editor? Editor = null);

public interface IAuthRepository
{
    Task<IReadOnlyList<Editor>> FindEditorsAsync(string identifier, CancellationToken cancellationToken);
    Task<Editor?> GetEditorAsync(Guid editorId, CancellationToken cancellationToken);
    Task<bool> CreateSessionAsync(Guid editorId, string expectedPasswordHash, RefreshToken token, CancellationToken cancellationToken);
    Task<RefreshRotationResult> RotateAsync(string tokenDigest, RefreshToken successor, DateTime nowUtc, CancellationToken cancellationToken);
    Task<bool> RevokeFamilyAsync(string tokenDigest, DateTime nowUtc, CancellationToken cancellationToken);
    Task<bool> CreateEditorAsync(Editor editor, CancellationToken cancellationToken);
    Task<bool> ChangePasswordAsync(string identifier, string passwordHash, DateTime nowUtc, CancellationToken cancellationToken);
}

public sealed class AuthRepository(BenevolenceContext context) : IAuthRepository
{
    public async Task<IReadOnlyList<Editor>> FindEditorsAsync(string identifier, CancellationToken cancellationToken) =>
        await context.Editors
            .AsNoTracking()
            .Where(editor => editor.Username == identifier || editor.Email == identifier)
            .OrderBy(editor => editor.Id)
            .Take(2)
            .ToListAsync(cancellationToken);

    public Task<Editor?> GetEditorAsync(Guid editorId, CancellationToken cancellationToken) =>
        context.Editors.AsNoTracking().SingleOrDefaultAsync(editor => editor.Id == editorId, cancellationToken);

    public Task<bool> CreateSessionAsync(
        Guid editorId,
        string expectedPasswordHash,
        RefreshToken token,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async () =>
        {
            var existing = await context.RefreshTokens
                .AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == token.Id, cancellationToken);
            if (existing is not null)
            {
                return existing.TokenDigest == token.TokenDigest && existing.RevokedAtUtc is null;
            }

            var editor = await LockEditorAsync(editorId, cancellationToken);
            if (editor is null || editor.PasswordHash != expectedPasswordHash)
            {
                return false;
            }

            context.RefreshTokens.Add(token);
            await context.SaveChangesAsync(cancellationToken);
            return true;
        }, cancellationToken);

    public Task<RefreshRotationResult> RotateAsync(
        string tokenDigest,
        RefreshToken successor,
        DateTime nowUtc,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async () =>
        {
            var tokenIdentity = await context.RefreshTokens
                .AsNoTracking()
                .Where(token => token.TokenDigest == tokenDigest)
                .Select(token => new { token.EditorId, token.FamilyId })
                .SingleOrDefaultAsync(cancellationToken);
            if (tokenIdentity is null || await LockEditorAsync(tokenIdentity.EditorId, cancellationToken) is not { } editor)
            {
                return new RefreshRotationResult(RefreshRotationStatus.Rejected);
            }

            var token = await context.RefreshTokens
                .FromSqlInterpolated($"SELECT * FROM \"RefreshTokens\" WHERE \"TokenDigest\" = {tokenDigest} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (token is null)
            {
                return new RefreshRotationResult(RefreshRotationStatus.Rejected);
            }

            if (token.ReplacedByTokenId == successor.Id)
            {
                var committedSuccessor = await context.RefreshTokens
                    .AsNoTracking()
                    .SingleOrDefaultAsync(item => item.Id == successor.Id, cancellationToken);
                return committedSuccessor?.RevokedAtUtc is null
                    ? new RefreshRotationResult(RefreshRotationStatus.Succeeded, editor)
                    : new RefreshRotationResult(RefreshRotationStatus.Rejected);
            }

            if (token.ConsumedAtUtc is not null)
            {
                await RevokeFamilyRowsAsync(token.FamilyId, nowUtc, cancellationToken);
                return new RefreshRotationResult(RefreshRotationStatus.Reused);
            }

            if (token.RevokedAtUtc is not null || token.ExpiresAtUtc <= nowUtc)
            {
                return new RefreshRotationResult(RefreshRotationStatus.Rejected);
            }

            token.ConsumedAtUtc = nowUtc;
            token.ReplacedByTokenId = successor.Id;
            successor.EditorId = token.EditorId;
            successor.FamilyId = token.FamilyId;
            context.RefreshTokens.Add(successor);
            await context.SaveChangesAsync(cancellationToken);
            return new RefreshRotationResult(RefreshRotationStatus.Succeeded, editor);
        }, cancellationToken);

    public Task<bool> RevokeFamilyAsync(string tokenDigest, DateTime nowUtc, CancellationToken cancellationToken) =>
        InTransactionAsync(async () =>
        {
            var identity = await context.RefreshTokens
                .AsNoTracking()
                .Where(token => token.TokenDigest == tokenDigest)
                .Select(token => new { token.EditorId, token.FamilyId })
                .SingleOrDefaultAsync(cancellationToken);
            if (identity is null || await LockEditorAsync(identity.EditorId, cancellationToken) is null)
            {
                return false;
            }

            await RevokeFamilyRowsAsync(identity.FamilyId, nowUtc, cancellationToken);
            return true;
        }, cancellationToken);

    public async Task<bool> CreateEditorAsync(Editor editor, CancellationToken cancellationToken)
    {
        try
        {
            return await InTransactionAsync(async () =>
            {
                await context.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(0, 1)", cancellationToken);
                if (await context.Editors.AnyAsync(
                    item => item.Username == editor.Username || item.Email == editor.Username ||
                            item.Username == editor.Email || item.Email == editor.Email,
                    cancellationToken))
                {
                    return false;
                }

                context.Editors.Add(editor);
                var pending = await context.Submissions.AsNoTracking().Select(submission => new
                {
                    submission.Id,
                    submission.SubmittedAtUtc,
                }).ToListAsync(cancellationToken);
                context.Inbox.AddRange(pending.Select(submission => new Inbox
                {
                    EditorId = editor.Id,
                    SubmissionId = submission.Id,
                    Date = submission.SubmittedAtUtc,
                }));
                await context.SaveChangesAsync(cancellationToken);
                return true;
            }, cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            context.ChangeTracker.Clear();
            var committed = await context.Editors.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == editor.Id, cancellationToken);
            return committed is not null &&
                   committed.Username == editor.Username &&
                   committed.Email == editor.Email &&
                   committed.PasswordHash == editor.PasswordHash;
        }
    }

    public Task<bool> ChangePasswordAsync(
        string identifier,
        string passwordHash,
        DateTime nowUtc,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async () =>
        {
            var matches = await context.Editors
                .AsNoTracking()
                .Where(editor => editor.Username == identifier || editor.Email == identifier)
                .Select(editor => editor.Id)
                .Take(2)
                .ToListAsync(cancellationToken);
            if (matches.Count != 1 || await LockEditorAsync(matches[0], cancellationToken) is not { } editor)
            {
                return false;
            }

            editor.PasswordHash = passwordHash;
            await context.RefreshTokens
                .Where(token => token.EditorId == editor.Id && token.RevokedAtUtc == null)
                .ExecuteUpdateAsync(setters => setters.SetProperty(token => token.RevokedAtUtc, nowUtc), cancellationToken);
            await context.SaveChangesAsync(cancellationToken);
            return true;
        }, cancellationToken);

    private Task<Editor?> LockEditorAsync(Guid editorId, CancellationToken cancellationToken) =>
        context.Editors
            .FromSqlInterpolated($"SELECT * FROM \"Editors\" WHERE \"Id\" = {editorId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

    private Task<int> RevokeFamilyRowsAsync(Guid familyId, DateTime nowUtc, CancellationToken cancellationToken) =>
        context.RefreshTokens
            .Where(token => token.FamilyId == familyId && token.RevokedAtUtc == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(token => token.RevokedAtUtc, nowUtc), cancellationToken);

    private async Task<T> InTransactionAsync<T>(Func<Task<T>> action, CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
            var result = await action();
            await transaction.CommitAsync(cancellationToken);
            return result;
        });
    }
}
