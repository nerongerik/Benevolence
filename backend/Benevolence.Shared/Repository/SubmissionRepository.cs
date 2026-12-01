using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

namespace Benevolence.Shared.Repository;

public enum SubmissionMutationStatus
{
    Succeeded,
    NotFound,
    MissingAuthor,
    Conflict,
}

public sealed record EditorEmailRecipient(string Email, Language Language);
public sealed record CreatedSubmission(Submission Submission, IReadOnlyList<EditorEmailRecipient> Recipients);
public sealed record AcceptedSubmission(
    SubmissionMutationStatus Status,
    Wisdom? Wisdom = null,
    bool Replayed = false,
    string? ContributorEmail = null,
    Language ContributorLanguage = Language.English,
    string? OriginalQuote = null);

public interface ISubmissionRepository
{
    Task<CreatedSubmission> CreateAsync(Submission submission, CancellationToken cancellationToken);
    Task<(IReadOnlyList<InboxItemResponse> Items, int TotalCount)> ListInboxAsync(
        Guid editorId, bool descending, int page, int pageSize, CancellationToken cancellationToken);
    Task<InboxItemResponse?> GetInboxAsync(Guid editorId, Guid inboxId, CancellationToken cancellationToken);
    Task MarkReadAsync(Guid editorId, IReadOnlyCollection<Guid> inboxIds, CancellationToken cancellationToken);
    Task<SubmissionMutationStatus> DeleteAsync(Guid editorId, Guid inboxId, CancellationToken cancellationToken);
    Task<AcceptedSubmission?> ResolveAcceptedAsync(
        Guid submissionId, Wisdom wisdom, CancellationToken cancellationToken);
    Task<AcceptedSubmission> AcceptAsync(
        Guid editorId, Guid submissionId, Wisdom wisdom, CancellationToken cancellationToken);
}

public sealed class SubmissionRepository(BenevolenceContext context) : ISubmissionRepository
{
    public async Task<CreatedSubmission> CreateAsync(Submission submission, CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            await context.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(0, 1)", cancellationToken);
            if (submission.AuthorId.HasValue &&
                !await context.Authors.AnyAsync(author => author.Id == submission.AuthorId, cancellationToken))
            {
                throw new KeyNotFoundException("The selected author no longer exists.");
            }

            var editors = await context.Editors.AsNoTracking()
                .Select(editor => new { editor.Id, editor.Email, editor.Language })
                .ToListAsync(cancellationToken);
            context.Submissions.Add(submission);
            context.Inbox.AddRange(editors.Select(editor => new Inbox
            {
                EditorId = editor.Id,
                SubmissionId = submission.Id,
                Date = submission.SubmittedAtUtc,
            }));
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new CreatedSubmission(
                submission,
                editors.Select(editor => new EditorEmailRecipient(editor.Email, editor.Language)).ToArray());
        });
    }

    public async Task<(IReadOnlyList<InboxItemResponse> Items, int TotalCount)> ListInboxAsync(
        Guid editorId, bool descending, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = context.Inbox.AsNoTracking().Where(entry => entry.EditorId == editorId);
        var totalCount = await query.CountAsync(cancellationToken);
        query = descending
            ? query.OrderByDescending(entry => entry.Date).ThenByDescending(entry => entry.Id)
            : query.OrderBy(entry => entry.Date).ThenBy(entry => entry.Id);
        var offset = (long)(page - 1) * pageSize;
        if (offset >= totalCount) return ([], totalCount);
        var items = await Project(query).Skip((int)offset).Take(pageSize).ToListAsync(cancellationToken);
        return (items, totalCount);
    }

    public Task<InboxItemResponse?> GetInboxAsync(
        Guid editorId, Guid inboxId, CancellationToken cancellationToken) =>
        Project(context.Inbox.AsNoTracking().Where(entry => entry.EditorId == editorId && entry.Id == inboxId))
            .SingleOrDefaultAsync(cancellationToken);

    public Task MarkReadAsync(
        Guid editorId, IReadOnlyCollection<Guid> inboxIds, CancellationToken cancellationToken) =>
        context.Inbox
            .Where(entry => entry.EditorId == editorId && inboxIds.Contains(entry.Id) && !entry.Read)
            .ExecuteUpdateAsync(setters => setters.SetProperty(entry => entry.Read, true), cancellationToken);

    public async Task<SubmissionMutationStatus> DeleteAsync(
        Guid editorId, Guid inboxId, CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            var entry = await context.Inbox.AsNoTracking()
                .SingleOrDefaultAsync(item => item.EditorId == editorId && item.Id == inboxId, cancellationToken);
            if (entry is null) return SubmissionMutationStatus.NotFound;
            await LockAsync(entry.SubmissionId, cancellationToken);
            var submission = await context.Submissions.SingleOrDefaultAsync(
                item => item.Id == entry.SubmissionId, cancellationToken);
            if (submission is null) return SubmissionMutationStatus.NotFound;
            context.Submissions.Remove(submission);
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return SubmissionMutationStatus.Succeeded;
        });
    }

    public async Task<AcceptedSubmission> AcceptAsync(
        Guid editorId,
        Guid submissionId,
        Wisdom wisdom,
        CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            await LockAsync(submissionId, cancellationToken);
            await LockAsync(wisdom.Id, cancellationToken);

            var byId = await context.Wisdoms.Include(item => item.Author).Include(item => item.TodaySelections)
                .SingleOrDefaultAsync(item => item.Id == wisdom.Id, cancellationToken);
            var bySource = await context.Wisdoms.Include(item => item.Author).Include(item => item.TodaySelections)
                .SingleOrDefaultAsync(item => item.SourceSubmissionId == submissionId, cancellationToken);
            if (byId is not null || bySource is not null)
            {
                if (byId is not null && bySource?.Id == byId.Id && Matches(byId, wisdom))
                {
                    await transaction.CommitAsync(cancellationToken);
                    return new AcceptedSubmission(SubmissionMutationStatus.Succeeded, byId, Replayed: true);
                }
                return new AcceptedSubmission(SubmissionMutationStatus.Conflict);
            }

            var submission = await context.Submissions
                .FromSqlInterpolated($"SELECT * FROM \"Submissions\" WHERE \"Id\" = {submissionId} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (submission is null || !await context.Inbox.AsNoTracking().AnyAsync(
                    entry => entry.EditorId == editorId && entry.SubmissionId == submissionId, cancellationToken))
            {
                return new AcceptedSubmission(SubmissionMutationStatus.NotFound);
            }

            var author = await context.Authors
                .FromSqlInterpolated($"SELECT * FROM \"Authors\" WHERE \"Id\" = {wisdom.AuthorId} FOR KEY SHARE")
                .SingleOrDefaultAsync(cancellationToken);
            if (author is null)
            {
                return new AcceptedSubmission(SubmissionMutationStatus.MissingAuthor);
            }
            wisdom.Author = author;

            wisdom = new Wisdom
            {
                Id = wisdom.Id,
                AuthorId = wisdom.AuthorId,
                Author = wisdom.Author,
                Quote = wisdom.Quote,
                Elaboration = wisdom.Elaboration,
                FurtherReading = wisdom.FurtherReading,
                Category = wisdom.Category,
                SourceSubmissionId = submission.Id,
                ContributorName = submission.SigningName,
            };
            context.Wisdoms.Add(wisdom);
            context.Submissions.Remove(submission);
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new AcceptedSubmission(
                SubmissionMutationStatus.Succeeded,
                wisdom,
                ContributorEmail: submission.Email,
                ContributorLanguage: submission.Language,
                OriginalQuote: submission.Quote);
        });
    }

    public async Task<AcceptedSubmission?> ResolveAcceptedAsync(
        Guid submissionId, Wisdom wisdom, CancellationToken cancellationToken)
    {
        var rows = await context.Wisdoms.AsNoTracking().Include(item => item.Author).Include(item => item.TodaySelections)
            .Where(item => item.Id == wisdom.Id || item.SourceSubmissionId == submissionId)
            .ToListAsync(cancellationToken);
        if (rows.Count == 0) return null;
        var byId = rows.SingleOrDefault(item => item.Id == wisdom.Id);
        var bySource = rows.SingleOrDefault(item => item.SourceSubmissionId == submissionId);
        return byId is not null && bySource?.Id == byId.Id && Matches(byId, wisdom)
            ? new AcceptedSubmission(SubmissionMutationStatus.Succeeded, byId, Replayed: true)
            : new AcceptedSubmission(SubmissionMutationStatus.Conflict);
    }

    private static IQueryable<InboxItemResponse> Project(IQueryable<Inbox> query) => query.Select(entry =>
        new InboxItemResponse(
            entry.Id,
            entry.SubmissionId,
            entry.Date,
            entry.Read,
            entry.Submission.SigningName,
            entry.Submission.Email,
            entry.Submission.Language,
            entry.Submission.AuthorId,
            entry.Submission.ProposedAuthorName,
            entry.Submission.Quote,
            entry.Submission.Elaboration));

    private Task LockAsync(Guid id, CancellationToken cancellationToken)
    {
        var bytes = id.ToByteArray();
        return context.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock({BitConverter.ToInt32(bytes, 0)}, {BitConverter.ToInt32(bytes, 4)})",
            cancellationToken);
    }

    private static bool Matches(Wisdom existing, Wisdom requested) =>
        existing.SourceSubmissionId == requested.SourceSubmissionId &&
        existing.AuthorId == requested.AuthorId && existing.Quote.SequenceEqual(requested.Quote) &&
        ((existing.Elaboration is null && requested.Elaboration is null) ||
         (existing.Elaboration is not null && requested.Elaboration is not null && existing.Elaboration.SequenceEqual(requested.Elaboration))) &&
        existing.FurtherReading.SequenceEqual(requested.FurtherReading) && existing.Category == requested.Category;
}
