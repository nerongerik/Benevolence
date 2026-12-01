using System.Net.Mail;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Models.Enums;
using Benevolence.Shared.Repository;

namespace Benevolence.API.Service;

public enum SubmissionOperationStatus
{
    Succeeded,
    Invalid,
    NotFound,
    Conflict,
}

public sealed record SubmissionOperationResult<T>(SubmissionOperationStatus Status, T? Value = default, string? Error = null);

public interface ISubmissionService
{
    Task<SubmissionOperationResult<SubmissionCreatedResponse>> CreateAsync(
        CreateSubmissionRequest request, CancellationToken cancellationToken);
    Task<PagedResponse<InboxItemResponse>> ListInboxAsync(
        Guid editorId, string direction, int page, int pageSize, CancellationToken cancellationToken);
    Task<InboxItemResponse?> GetInboxAsync(Guid editorId, Guid inboxId, CancellationToken cancellationToken);
    Task<SubmissionOperationResult<bool>> MarkReadAsync(
        Guid editorId, MarkInboxReadRequest request, CancellationToken cancellationToken);
    Task<SubmissionOperationResult<bool>> DeleteAsync(
        Guid editorId, Guid inboxId, CancellationToken cancellationToken);
}

public sealed class SubmissionService(
    ISubmissionRepository repository,
    IEmailSender emailSender,
    TimeProvider timeProvider,
    ILogger<SubmissionService> logger) : ISubmissionService
{
    public const int DefaultPageSize = 20;
    public const int MaximumPageSize = 100;
    public const int MaximumSigningNameLength = 200;
    public const int MaximumEmailLength = 320;
    public const int MaximumProposedAuthorLength = 200;

    public async Task<SubmissionOperationResult<SubmissionCreatedResponse>> CreateAsync(
        CreateSubmissionRequest request, CancellationToken cancellationToken)
    {
        var signingName = Normalize(request.SigningName);
        var email = Normalize(request.Email);
        var proposedAuthor = Normalize(request.ProposedAuthorName);
        var quote = Normalize(request.Quote);
        var elaboration = Normalize(request.Elaboration);
        if (signingName is null || signingName.Length > MaximumSigningNameLength)
            return Invalid<SubmissionCreatedResponse>("Signing name is required and too long.");
        if (email is null || email.Length > MaximumEmailLength || !MailAddress.TryCreate(email, out var parsedEmail))
            return Invalid<SubmissionCreatedResponse>("A valid email address is required.");
        email = parsedEmail.Address;
        if (!Enum.IsDefined(request.Language))
            return Invalid<SubmissionCreatedResponse>("Language must be English or Serbian Cyrillic.");
        if (!ContentRules.HasOneAuthorChoice(request.AuthorId, proposedAuthor) || request.AuthorId == Guid.Empty)
            return Invalid<SubmissionCreatedResponse>("Choose exactly one existing or proposed author.");
        if (proposedAuthor?.Length > MaximumProposedAuthorLength)
            return Invalid<SubmissionCreatedResponse>("The proposed author name is too long.");
        if (quote is null || quote.Length > WisdomValues.MaximumQuoteLength)
            return Invalid<SubmissionCreatedResponse>("Quote is required and too long.");
        if (elaboration?.Length > WisdomValues.MaximumElaborationLength)
            return Invalid<SubmissionCreatedResponse>("Elaboration is too long.");

        var submission = new Submission
        {
            SigningName = signingName,
            Email = email,
            SubmittedAtUtc = timeProvider.GetUtcNow().UtcDateTime,
            Language = request.Language,
            AuthorId = request.AuthorId,
            ProposedAuthorName = proposedAuthor,
            Quote = quote,
            Elaboration = elaboration,
        };
        CreatedSubmission created;
        try
        {
            created = await repository.CreateAsync(submission, cancellationToken);
        }
        catch (KeyNotFoundException)
        {
            return new(SubmissionOperationStatus.NotFound, Error: "The selected author no longer exists.");
        }

        foreach (var recipient in created.Recipients)
        {
            var message = ContributionEmails.NewSubmission(submission.SigningName, submission.Email, submission.Quote);
            try
            {
                await emailSender.SendAsync(recipient.Email, message.Subject, message.Html, CancellationToken.None);
            }
            catch (Exception error)
            {
                logger.LogWarning("Editor contribution email failed after persistence: {ErrorType}", error.GetType().Name);
            }
        }
        return new(SubmissionOperationStatus.Succeeded,
            new SubmissionCreatedResponse(submission.Id, submission.SubmittedAtUtc));
    }

    public async Task<PagedResponse<InboxItemResponse>> ListInboxAsync(
        Guid editorId, string direction, int page, int pageSize, CancellationToken cancellationToken)
    {
        if (direction is not ("asc" or "desc")) throw new ArgumentException("Direction is invalid.", nameof(direction));
        ArgumentOutOfRangeException.ThrowIfLessThan(page, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(pageSize, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(pageSize, MaximumPageSize);
        var (items, totalCount) = await repository.ListInboxAsync(
            editorId, direction == "desc", page, pageSize, cancellationToken);
        return new(items, page, pageSize, totalCount);
    }

    public Task<InboxItemResponse?> GetInboxAsync(
        Guid editorId, Guid inboxId, CancellationToken cancellationToken) =>
        repository.GetInboxAsync(editorId, inboxId, cancellationToken);

    public async Task<SubmissionOperationResult<bool>> MarkReadAsync(
        Guid editorId, MarkInboxReadRequest request, CancellationToken cancellationToken)
    {
        var ids = request.InboxEntryIds?.Distinct().ToArray() ?? [];
        if (ids.Length is < 1 or > MaximumPageSize || ids.Any(id => id == Guid.Empty))
            return Invalid<bool>("Supply between 1 and 100 Inbox entry IDs.");
        await repository.MarkReadAsync(editorId, ids, cancellationToken);
        return new(SubmissionOperationStatus.Succeeded, true);
    }

    public async Task<SubmissionOperationResult<bool>> DeleteAsync(
        Guid editorId, Guid inboxId, CancellationToken cancellationToken)
    {
        var result = await repository.DeleteAsync(editorId, inboxId, cancellationToken);
        return result == SubmissionMutationStatus.Succeeded
            ? new(SubmissionOperationStatus.Succeeded, true)
            : new(SubmissionOperationStatus.NotFound);
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static SubmissionOperationResult<T> Invalid<T>(string error) => new(SubmissionOperationStatus.Invalid, Error: error);
}
