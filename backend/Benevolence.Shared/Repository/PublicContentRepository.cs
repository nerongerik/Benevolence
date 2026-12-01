using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Microsoft.EntityFrameworkCore;

namespace Benevolence.Shared.Repository;

public interface IPublicContentRepository
{
    Task<Today?> GetDailyWisdomAsync(string audienceType, CancellationToken cancellationToken);

    Task<(IReadOnlyList<AuthorAutocompleteResponse> Items, int TotalCount)> SearchAuthorsAsync(
        string search,
        int page,
        int pageSize,
        CancellationToken cancellationToken);
}

public sealed class PublicContentRepository(BenevolenceContext context) : IPublicContentRepository
{
    public Task<Today?> GetDailyWisdomAsync(string audienceType, CancellationToken cancellationToken) =>
        context.Today
            .AsNoTracking()
            .Include(today => today.Wisdom)
            .ThenInclude(wisdom => wisdom.Author)
            .SingleOrDefaultAsync(today => today.Type == audienceType, cancellationToken);

    public async Task<(IReadOnlyList<AuthorAutocompleteResponse> Items, int TotalCount)> SearchAuthorsAsync(
        string search,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        var pattern = $"%{EscapeLikePattern(search)}%";
        var query = context.Authors
            .AsNoTracking()
            .Where(author =>
                EF.Functions.ILike(author.Name[0], pattern, "\\") ||
                EF.Functions.ILike(author.Name[1], pattern, "\\"));

        var totalCount = await query.CountAsync(cancellationToken);
        var offset = (long)(page - 1) * pageSize;
        if (offset >= totalCount)
        {
            return ([], totalCount);
        }

        var items = await query
            .OrderBy(author => author.Name[0])
            .ThenBy(author => author.Name[1])
            .ThenBy(author => author.Id)
            .Skip((int)offset)
            .Take(pageSize)
            .Select(author => new AuthorAutocompleteResponse(author.Id, author.Name))
            .ToListAsync(cancellationToken);

        return (items, totalCount);
    }

    internal static string EscapeLikePattern(string value) =>
        value.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
