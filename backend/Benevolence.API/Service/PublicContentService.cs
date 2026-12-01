using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Repository;

namespace Benevolence.API.Service;

public interface IPublicContentService
{
    Task<DailyWisdomResponse?> GetDailyWisdomAsync(string audienceType, CancellationToken cancellationToken);

    Task<PagedResponse<AuthorAutocompleteResponse>> SearchAuthorsAsync(
        string search,
        int page,
        int pageSize,
        CancellationToken cancellationToken);
}

public sealed class PublicContentService(IPublicContentRepository repository) : IPublicContentService
{
    public const int DefaultPageSize = 20;
    public const int MaximumPageSize = 100;
    public const int MaximumSearchLength = 200;

    public async Task<DailyWisdomResponse?> GetDailyWisdomAsync(string audienceType, CancellationToken cancellationToken)
    {
        if (!WisdomValues.AudienceTypes.Contains(audienceType))
            throw new ArgumentException("Audience type is invalid.", nameof(audienceType));
        var today = await repository.GetDailyWisdomAsync(audienceType, cancellationToken);
        if (today is null)
        {
            return null;
        }

        var wisdom = today.Wisdom;
        return new DailyWisdomResponse(
            today.Type,
            wisdom.Id,
            wisdom.Quote,
            wisdom.Elaboration,
            wisdom.Category,
            wisdom.FurtherReading
                .Select(item => new FurtherReadingResponse(item.English, item.Serbian))
                .ToArray(),
            wisdom.ContributorName is null ? null : new ContributorCreditResponse(wisdom.ContributorName),
            wisdom.Author.Id,
            wisdom.Author.Name,
            wisdom.Author.Images.Select(image => image.Url).ToArray(),
            new SelectionMetadataResponse(today.Date));
    }

    public async Task<PagedResponse<AuthorAutocompleteResponse>> SearchAuthorsAsync(
        string search,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(page, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(pageSize, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(pageSize, MaximumPageSize);

        search = search.Trim();
        if (search.Length > MaximumSearchLength)
        {
            throw new ArgumentException($"Search cannot exceed {MaximumSearchLength} characters.", nameof(search));
        }

        if (search.Length == 0)
        {
            return new PagedResponse<AuthorAutocompleteResponse>([], page, pageSize, 0);
        }

        var (items, totalCount) = await repository.SearchAuthorsAsync(
            search,
            page,
            pageSize,
            cancellationToken);
        return new PagedResponse<AuthorAutocompleteResponse>(items, page, pageSize, totalCount);
    }
}
