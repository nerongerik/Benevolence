using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Repository;

namespace Benevolence.API.Service;

public enum WisdomOperationStatus
{
    Succeeded,
    NotFound,
    Conflict,
    Invalid,
    RecentConfirmationRequired,
}

public sealed record WisdomOperationResult<T>(WisdomOperationStatus Status, T? Value = default, string? Error = null);

public interface IWisdomService
{
    Task<IReadOnlyList<WisdomSummaryResponse>> ListAllAsync(CancellationToken cancellationToken);
    Task<IReadOnlyList<FurtherReadingResponse>> ListFurtherReadingAsync(CancellationToken cancellationToken);
    Task<PagedResponse<WisdomSummaryResponse>> ListAsync(
        string search, Guid? authorId, string category, string sort, string direction,
        int page, int pageSize, CancellationToken cancellationToken);
    Task<WisdomDetailResponse?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<WisdomOperationResult<WisdomDetailResponse>> CreateAsync(SaveWisdomRequest request, CancellationToken cancellationToken);
    Task<WisdomOperationResult<WisdomDetailResponse>> UpdateAsync(
        Guid id, UpdateWisdomRequest request, CancellationToken cancellationToken);
    Task<WisdomOperationResult<bool>> DeleteAsync(Guid id, CancellationToken cancellationToken);
    Task<WisdomOperationResult<ForceTodayResponse>> ForceTodayAsync(
        ForceTodayRequest request, CancellationToken cancellationToken);
    Task<WisdomOperationResult<WisdomDetailResponse>> AcceptSubmissionAsync(
        Guid editorId, Guid submissionId, AcceptSubmissionRequest request, CancellationToken cancellationToken);
}

public sealed class WisdomService(
    IWisdomRepository repository,
    ISubmissionRepository submissionRepository,
    IEmailSender emailSender,
    SelectionSettings selectionSettings,
    TimeProvider timeProvider,
    ILogger<WisdomService> logger) : IWisdomService
{
    public Task<IReadOnlyList<WisdomSummaryResponse>> ListAllAsync(CancellationToken cancellationToken) =>
        repository.ListAllAsync(cancellationToken);

    public async Task<IReadOnlyList<FurtherReadingResponse>> ListFurtherReadingAsync(CancellationToken cancellationToken) =>
        (await repository.ListFurtherReadingAsync(cancellationToken))
        .Select(item => new FurtherReadingResponse(item.English, item.Serbian)).ToArray();

    public const int DefaultPageSize = 20;
    public const int MaximumPageSize = 100;
    public const int MaximumSearchLength = 200;

    private static readonly HashSet<string> Sorts =
        ["quoteEnglish", "quoteSerbian", "authorEnglish", "authorSerbian", "category"];
    private static readonly HashSet<string> Directions = ["asc", "desc"];

    public async Task<PagedResponse<WisdomSummaryResponse>> ListAsync(
        string search,
        Guid? authorId,
        string category,
        string sort,
        string direction,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        search = search.Trim();
        if (search.Length > MaximumSearchLength) throw new ArgumentException("Search is too long.", nameof(search));
        if (category != "all" && !WisdomValues.Categories.Contains(category))
            throw new ArgumentException("Category is invalid.", nameof(category));
        if (!Sorts.Contains(sort)) throw new ArgumentException("Sort is invalid.", nameof(sort));
        if (!Directions.Contains(direction)) throw new ArgumentException("Direction is invalid.", nameof(direction));
        ArgumentOutOfRangeException.ThrowIfLessThan(page, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(pageSize, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(pageSize, MaximumPageSize);

        var (items, totalCount) = await repository.ListAsync(
            search, authorId, category == "all" ? null : category, sort, direction == "desc", page, pageSize, cancellationToken);
        return new(items, page, pageSize, totalCount);
    }

    public async Task<WisdomDetailResponse?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var wisdom = await repository.GetAsync(id, cancellationToken);
        return wisdom is null ? null : Detail(wisdom);
    }

    public async Task<WisdomOperationResult<WisdomDetailResponse>> CreateAsync(
        SaveWisdomRequest request,
        CancellationToken cancellationToken)
    {
        if (request.Id == Guid.Empty) return Invalid<WisdomDetailResponse>("Wisdom ID is required.");
        var validation = ValidateContent(request.Quote, request.Elaboration, request.FurtherReading, request.Category);
        if (validation.Error is not null) return Invalid<WisdomDetailResponse>(validation.Error);
        if (request.AuthorId == Guid.Empty) return Invalid<WisdomDetailResponse>("Author is required.");

        var wisdom = new Wisdom
        {
            Id = request.Id,
            AuthorId = request.AuthorId,
            Quote = validation.Quote!,
            Elaboration = validation.Elaboration,
            FurtherReading = validation.FurtherReading!,
            Category = validation.Category!,
        };

        var existing = await repository.GetAsync(request.Id, cancellationToken);
        if (existing is not null)
        {
            return Matches(existing, wisdom)
                ? new(WisdomOperationStatus.Succeeded, Detail(existing))
                : new(WisdomOperationStatus.Conflict, Error: "This save identifier already belongs to another wisdom.");
        }

        return await CreatedResultAsync(
            await repository.CreateAsync(wisdom, cancellationToken), wisdom, cancellationToken);
    }

    public async Task<WisdomOperationResult<WisdomDetailResponse>> UpdateAsync(
        Guid id,
        UpdateWisdomRequest request,
        CancellationToken cancellationToken)
    {
        var validation = ValidateContent(request.Quote, request.Elaboration, request.FurtherReading, request.Category);
        if (validation.Error is not null) return Invalid<WisdomDetailResponse>(validation.Error);
        if (request.AuthorId == Guid.Empty) return Invalid<WisdomDetailResponse>("Author is required.");
        var result = await repository.UpdateAsync(new Wisdom
        {
            Id = id,
            AuthorId = request.AuthorId,
            Quote = validation.Quote!,
            Elaboration = validation.Elaboration,
            FurtherReading = validation.FurtherReading!,
            Category = validation.Category!,
        }, cancellationToken);
        if (result.Status == WisdomMutationStatus.Conflict)
            return new(WisdomOperationStatus.Conflict, Error:
                "The category is incompatible with an audience currently using this wisdom. Replace the current selection first.");
        if (result.Status != WisdomMutationStatus.Succeeded) return MutationError<WisdomDetailResponse>(result.Status);
        return new(WisdomOperationStatus.Succeeded, (await GetAsync(id, cancellationToken))!);
    }

    public async Task<WisdomOperationResult<WisdomDetailResponse>> AcceptSubmissionAsync(
        Guid editorId,
        Guid submissionId,
        AcceptSubmissionRequest request,
        CancellationToken cancellationToken)
    {
        if (editorId == Guid.Empty || submissionId == Guid.Empty || request.WisdomId == Guid.Empty)
            return Invalid<WisdomDetailResponse>("Editor, submission, and wisdom IDs are required.");
        var validation = ValidateContent(request.Quote, request.Elaboration, request.FurtherReading, request.Category);
        if (validation.Error is not null) return Invalid<WisdomDetailResponse>(validation.Error);
        if (request.AuthorId == Guid.Empty) return Invalid<WisdomDetailResponse>("Author is required.");

        var wisdom = new Wisdom
        {
            Id = request.WisdomId,
            AuthorId = request.AuthorId,
            Quote = validation.Quote!,
            Elaboration = validation.Elaboration,
            FurtherReading = validation.FurtherReading!,
            Category = validation.Category!,
            SourceSubmissionId = submissionId,
        };

        var resolved = await submissionRepository.ResolveAcceptedAsync(submissionId, wisdom, cancellationToken);
        if (resolved is not null)
        {
            return resolved.Status == SubmissionMutationStatus.Succeeded
                ? new(WisdomOperationStatus.Succeeded, Detail(resolved.Wisdom!))
                : AcceptanceError(resolved.Status);
        }

        var accepted = await submissionRepository.AcceptAsync(
            editorId, submissionId, wisdom, cancellationToken);

        if (accepted.Status != SubmissionMutationStatus.Succeeded) return AcceptanceError(accepted.Status);
        if (!accepted.Replayed && accepted.ContributorEmail is not null && accepted.OriginalQuote is not null)
        {
            var message = ContributionEmails.Accepted(
                accepted.ContributorLanguage, accepted.Wisdom!.ContributorName!, accepted.OriginalQuote);
            try
            {
                await emailSender.SendAsync(
                    accepted.ContributorEmail, message.Subject, message.Html, CancellationToken.None);
            }
            catch (Exception error)
            {
                logger.LogWarning("Contributor acceptance email failed after persistence: {ErrorType}", error.GetType().Name);
            }
        }
        return new(WisdomOperationStatus.Succeeded, Detail(accepted.Wisdom!));
    }

    public async Task<WisdomOperationResult<bool>> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var status = await repository.DeleteAsync(id, cancellationToken);
        return status == WisdomMutationStatus.Succeeded
            ? new(WisdomOperationStatus.Succeeded, true)
            : MutationError<bool>(status);
    }

    public async Task<WisdomOperationResult<ForceTodayResponse>> ForceTodayAsync(
        ForceTodayRequest request,
        CancellationToken cancellationToken)
    {
        if (request.WisdomId == Guid.Empty) return Invalid<ForceTodayResponse>("Wisdom is required.");
        var result = await repository.ForceTodayAsync(
            request.WisdomId,
            request.Confirmed,
            selectionSettings,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
        return result.Status switch
        {
            WisdomMutationStatus.Succeeded => new(
                WisdomOperationStatus.Succeeded,
                new ForceTodayResponse(request.WisdomId, result.SelectedAtUtc!.Value)),
            WisdomMutationStatus.RecentConfirmationRequired => new(
                WisdomOperationStatus.RecentConfirmationRequired,
                Error: "This wisdom is recent. Confirm selection to use it again."),
            WisdomMutationStatus.Conflict => new(WisdomOperationStatus.Conflict, Error: result.Error),
            _ => MutationError<ForceTodayResponse>(result.Status),
        };
    }

    private async Task<WisdomOperationResult<WisdomDetailResponse>> CreatedResultAsync(
        SavedWisdom result,
        Wisdom requested,
        CancellationToken cancellationToken)
    {
        if (result.Status != WisdomMutationStatus.Succeeded) return MutationError<WisdomDetailResponse>(result.Status);
        if (result.Existing && !Matches(result.Wisdom!, requested))
            return new(WisdomOperationStatus.Conflict, Error: "This save identifier already belongs to another wisdom.");
        return new(WisdomOperationStatus.Succeeded, (await GetAsync(requested.Id, cancellationToken))!);
    }

    private static (string[]? Quote, string[]? Elaboration, List<FurtherReading>? FurtherReading, string? Category, string? Error)
        ValidateContent(
            IReadOnlyList<string> quote,
            IReadOnlyList<string>? elaboration,
            IReadOnlyList<FurtherReadingResponse> furtherReading,
            string category)
    {
        var normalizedQuote = Localized(quote, WisdomValues.MaximumQuoteLength);
        if (normalizedQuote is null) return (null, null, null, null, "English and Serbian quotes are required.");
        string[]? normalizedElaboration = null;
        if (elaboration is not null)
        {
            normalizedElaboration = Localized(elaboration);
            if (normalizedElaboration is null)
                return (null, null, null, null, "Elaboration must be absent or complete in English and Serbian.");
        }
        if (furtherReading.Count > WisdomValues.MaximumFurtherReadingEntries)
            return (null, null, null, null, "Too many further-reading entries.");
        var normalizedReading = new List<FurtherReading>(furtherReading.Count);
        foreach (var item in furtherReading)
        {
            if (item is null)
                return (null, null, null, null, "Each further-reading entry needs English or Serbian text on one line.");
            var english = Optional(item.English);
            var serbian = Optional(item.Serbian);
            if ((english is null && serbian is null) ||
                !IsSingleLine(english) ||
                !IsSingleLine(serbian))
            {
                return (null, null, null, null, "Each further-reading entry needs English or Serbian text on one line.");
            }
            normalizedReading.Add(new FurtherReading(english, serbian));
        }
        category = category.Trim();
        if (!WisdomValues.Categories.Contains(category)) return (null, null, null, null, "Category is invalid.");
        return (normalizedQuote, normalizedElaboration, normalizedReading, category, null);
    }

    private static string[]? Localized(IReadOnlyList<string> value, int? maximum = null) =>
        value.Count == 2 && value.All(item =>
            !string.IsNullOrWhiteSpace(item) && (maximum is null || item.Trim().Length <= maximum))
            ? value.Select(item => item.Trim()).ToArray()
            : null;

    private static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static bool IsSingleLine(string? value) => value is null || !value.Contains('\r') && !value.Contains('\n');

    private static bool Matches(Wisdom existing, Wisdom requested) =>
        existing.AuthorId == requested.AuthorId && existing.Quote.SequenceEqual(requested.Quote) &&
        ((existing.Elaboration is null && requested.Elaboration is null) ||
         (existing.Elaboration is not null && requested.Elaboration is not null && existing.Elaboration.SequenceEqual(requested.Elaboration))) &&
        existing.FurtherReading.SequenceEqual(requested.FurtherReading) && existing.Category == requested.Category &&
        existing.SourceSubmissionId is null && existing.ContributorName is null;

    private static WisdomDetailResponse Detail(Wisdom wisdom) => new(
        wisdom.Id,
        wisdom.AuthorId,
        wisdom.Author.Name,
        wisdom.Quote,
        wisdom.Elaboration,
        wisdom.FurtherReading.Select(item => new FurtherReadingResponse(item.English, item.Serbian)).ToArray(),
        wisdom.Category,
        wisdom.ContributorName,
        wisdom.TodaySelections.Count > 0);

    private static WisdomOperationResult<T> Invalid<T>(string error) => new(WisdomOperationStatus.Invalid, Error: error);

    private static WisdomOperationResult<T> MutationError<T>(WisdomMutationStatus status) => status switch
    {
        WisdomMutationStatus.NotFound or WisdomMutationStatus.MissingAuthor => new(WisdomOperationStatus.NotFound),
        _ => new(WisdomOperationStatus.Conflict),
    };

    private static WisdomOperationResult<WisdomDetailResponse> AcceptanceError(SubmissionMutationStatus status) => status switch
    {
        SubmissionMutationStatus.NotFound or SubmissionMutationStatus.MissingAuthor =>
            new(WisdomOperationStatus.NotFound),
        _ => new(WisdomOperationStatus.Conflict),
    };

}
