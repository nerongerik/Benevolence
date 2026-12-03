using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Benevolence.Shared.Repository;

public enum WisdomMutationStatus
{
    Succeeded,
    NotFound,
    MissingAuthor,
    Conflict,
    RecentConfirmationRequired,
}

public sealed record SavedWisdom(WisdomMutationStatus Status, Wisdom? Wisdom = null, bool Existing = false);
public sealed record ForceSelectionResult(WisdomMutationStatus Status, DateTime? SelectedAtUtc = null, string? Error = null);

public interface IWisdomRepository
{
    Task<IReadOnlyList<FurtherReading>> ListFurtherReadingAsync(CancellationToken cancellationToken);
    Task<(IReadOnlyList<WisdomSummaryResponse> Items, int TotalCount)> ListAsync(
        string search,
        Guid? authorId,
        string? category,
        string sort,
        bool descending,
        int page,
        int pageSize,
        CancellationToken cancellationToken);
    Task<Wisdom?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<SavedWisdom> CreateAsync(Wisdom wisdom, CancellationToken cancellationToken);
    Task<SavedWisdom> UpdateAsync(Wisdom wisdom, CancellationToken cancellationToken);
    Task<WisdomMutationStatus> DeleteAsync(Guid id, CancellationToken cancellationToken);
    Task<ForceSelectionResult> ForceTodayAsync(
        Guid wisdomId,
        bool confirmed,
        SelectionSettings settings,
        DateTime nowUtc,
        CancellationToken cancellationToken);
}

public sealed class WisdomRepository(BenevolenceContext context) : IWisdomRepository
{
    public async Task<IReadOnlyList<FurtherReading>> ListFurtherReadingAsync(CancellationToken cancellationToken) =>
        (await context.Wisdoms.AsNoTracking()
            .Select(wisdom => wisdom.FurtherReading)
            .ToListAsync(cancellationToken))
        .SelectMany(reading => reading).ToArray();

    public async Task<(IReadOnlyList<WisdomSummaryResponse> Items, int TotalCount)> ListAsync(
        string search,
        Guid? authorId,
        string? category,
        string sort,
        bool descending,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        var query = context.Wisdoms.AsNoTracking();
        if (search.Length > 0)
        {
            var pattern = $"%{PublicContentRepository.EscapeLikePattern(search)}%";
            query = query.Where(wisdom =>
                EF.Functions.ILike(wisdom.Quote[0], pattern, "\\") ||
                EF.Functions.ILike(wisdom.Quote[1], pattern, "\\"));
        }
        if (authorId.HasValue) query = query.Where(wisdom => wisdom.AuthorId == authorId);
        if (category is not null) query = query.Where(wisdom => wisdom.Category == category);

        var totalCount = await query.CountAsync(cancellationToken);
        query = (sort, descending) switch
        {
            ("quoteSerbian", true) => query.OrderByDescending(wisdom => wisdom.Quote[1]).ThenByDescending(wisdom => wisdom.Id),
            ("quoteSerbian", false) => query.OrderBy(wisdom => wisdom.Quote[1]).ThenBy(wisdom => wisdom.Id),
            ("authorEnglish", true) => query.OrderByDescending(wisdom => wisdom.Author.Name[0]).ThenByDescending(wisdom => wisdom.Id),
            ("authorEnglish", false) => query.OrderBy(wisdom => wisdom.Author.Name[0]).ThenBy(wisdom => wisdom.Id),
            ("authorSerbian", true) => query.OrderByDescending(wisdom => wisdom.Author.Name[1]).ThenByDescending(wisdom => wisdom.Id),
            ("authorSerbian", false) => query.OrderBy(wisdom => wisdom.Author.Name[1]).ThenBy(wisdom => wisdom.Id),
            ("category", true) => query.OrderByDescending(wisdom => wisdom.Category).ThenByDescending(wisdom => wisdom.Id),
            ("category", false) => query.OrderBy(wisdom => wisdom.Category).ThenBy(wisdom => wisdom.Id),
            (_, true) => query.OrderByDescending(wisdom => wisdom.Quote[0]).ThenByDescending(wisdom => wisdom.Id),
            _ => query.OrderBy(wisdom => wisdom.Quote[0]).ThenBy(wisdom => wisdom.Id),
        };

        var offset = (long)(page - 1) * pageSize;
        if (offset >= totalCount) return ([], totalCount);
        var items = await query.Skip((int)offset).Take(pageSize)
            .Select(wisdom => new WisdomSummaryResponse(
                wisdom.Id,
                wisdom.AuthorId,
                wisdom.Author.Name,
                wisdom.Quote,
                wisdom.Category,
                wisdom.ContributorName,
                wisdom.TodaySelections.Any(),
                wisdom.TodaySelections.Select(today => today.Type).ToArray()))
            .ToListAsync(cancellationToken);
        return (items, totalCount);
    }

    public Task<Wisdom?> GetAsync(Guid id, CancellationToken cancellationToken) =>
        context.Wisdoms.AsNoTracking()
            .Include(wisdom => wisdom.Author)
            .Include(wisdom => wisdom.TodaySelections)
            .SingleOrDefaultAsync(wisdom => wisdom.Id == id, cancellationToken);

    public Task<SavedWisdom> CreateAsync(Wisdom wisdom, CancellationToken cancellationToken) =>
        InTransactionAsync(wisdom.Id, async () =>
        {
            var existing = await context.Wisdoms
                .Include(item => item.Author)
                .Include(item => item.TodaySelections)
                .SingleOrDefaultAsync(item => item.Id == wisdom.Id, cancellationToken);
            if (existing is not null) return new SavedWisdom(WisdomMutationStatus.Succeeded, existing, true);

            var author = await context.Authors
                .FromSqlInterpolated($"SELECT * FROM \"Authors\" WHERE \"Id\" = {wisdom.AuthorId} FOR KEY SHARE")
                .AsNoTracking()
                .SingleOrDefaultAsync(cancellationToken);
            if (author is null)
            {
                return new SavedWisdom(WisdomMutationStatus.MissingAuthor);
            }

            context.Wisdoms.Add(wisdom);
            await context.SaveChangesAsync(cancellationToken);
            return new SavedWisdom(WisdomMutationStatus.Succeeded, wisdom);
        }, cancellationToken);

    public Task<SavedWisdom> UpdateAsync(Wisdom wisdom, CancellationToken cancellationToken) =>
        InTransactionAsync(Guid.Empty, async () =>
        {
            var author = await context.Authors
                .FromSqlInterpolated($"SELECT * FROM \"Authors\" WHERE \"Id\" = {wisdom.AuthorId} FOR KEY SHARE")
                .AsNoTracking()
                .SingleOrDefaultAsync(cancellationToken);
            if (author is null)
            {
                return new SavedWisdom(WisdomMutationStatus.MissingAuthor);
            }
            var existing = await context.Wisdoms
                .FromSqlInterpolated($"SELECT * FROM \"Wisdoms\" WHERE \"Id\" = {wisdom.Id} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (existing is null) return new SavedWisdom(WisdomMutationStatus.NotFound);

            var currentAudienceTypes = await context.Today.AsNoTracking()
                .Where(today => today.WisdomId == wisdom.Id)
                .Select(today => today.Type)
                .ToListAsync(cancellationToken);
            if (currentAudienceTypes.Any(type => !WisdomValues.IsEligible(type, wisdom.Category)))
                return new SavedWisdom(WisdomMutationStatus.Conflict);

            existing.AuthorId = wisdom.AuthorId;
            existing.Quote = wisdom.Quote;
            existing.Elaboration = wisdom.Elaboration;
            existing.FurtherReading = wisdom.FurtherReading;
            existing.Category = wisdom.Category;
            await context.SaveChangesAsync(cancellationToken);
            return new SavedWisdom(WisdomMutationStatus.Succeeded, existing);
        }, cancellationToken);

    public async Task<WisdomMutationStatus> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        try
        {
            return await InTransactionAsync(Guid.Empty, async () =>
            {
                var wisdom = await context.Wisdoms
                    .FromSqlInterpolated($"SELECT * FROM \"Wisdoms\" WHERE \"Id\" = {id} FOR UPDATE")
                    .SingleOrDefaultAsync(cancellationToken);
                if (wisdom is null) return WisdomMutationStatus.NotFound;
                if (await context.Today.AsNoTracking().AnyAsync(today => today.WisdomId == id, cancellationToken))
                {
                    return WisdomMutationStatus.Conflict;
                }
                context.Wisdoms.Remove(wisdom);
                await context.SaveChangesAsync(cancellationToken);
                return WisdomMutationStatus.Succeeded;
            }, cancellationToken);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException postgres &&
            postgres.SqlState is PostgresErrorCodes.ForeignKeyViolation or PostgresErrorCodes.RestrictViolation)
        {
            return WisdomMutationStatus.Conflict;
        }
    }

    public Task<ForceSelectionResult> ForceTodayAsync(
        Guid wisdomId,
        bool confirmed,
        SelectionSettings settings,
        DateTime nowUtc,
        CancellationToken cancellationToken) =>
        InTransactionAsync(Guid.Empty, async () =>
        {
            var selectedWisdom = await context.Wisdoms
                .FromSqlInterpolated($"SELECT * FROM \"Wisdoms\" WHERE \"Id\" = {wisdomId} FOR KEY SHARE")
                .AsNoTracking()
                .SingleOrDefaultAsync(cancellationToken);
            if (selectedWisdom is null)
            {
                return new ForceSelectionResult(WisdomMutationStatus.NotFound);
            }
            if (selectedWisdom.Category != WisdomValues.UniversalCategory)
                return new ForceSelectionResult(
                    WisdomMutationStatus.Conflict,
                    Error: "Only a universal wisdom can be forced into all three daily selections.");

            var todayRows = await context.Today
                .FromSqlRaw("SELECT * FROM \"Today\" FOR UPDATE")
                .ToListAsync(cancellationToken);
            var religious = await context.ReligiousRecents
                .FromSqlRaw("SELECT * FROM \"ReligiousRecents\" FOR UPDATE")
                .ToListAsync(cancellationToken);
            var universal = await context.UniversalRecents
                .FromSqlRaw("SELECT * FROM \"UniversalRecents\" FOR UPDATE")
                .ToListAsync(cancellationToken);
            var everyday = await context.EverydayRecents
                .FromSqlRaw("SELECT * FROM \"EverydayRecents\" FOR UPDATE")
                .ToListAsync(cancellationToken);
            if (!confirmed && (religious.Any(row => row.WisdomId == wisdomId) ||
                universal.Any(row => row.WisdomId == wisdomId) ||
                everyday.Any(row => row.WisdomId == wisdomId)))
            {
                return new ForceSelectionResult(WisdomMutationStatus.RecentConfirmationRequired);
            }

            var religiousTarget = religious.SingleOrDefault(row => row.WisdomId == wisdomId);
            if (religiousTarget is null)
            {
                religiousTarget = new ReligiousRecent { WisdomId = wisdomId, Date = nowUtc };
                context.ReligiousRecents.Add(religiousTarget);
                religious.Add(religiousTarget);
            }
            else religiousTarget.Date = nowUtc;

            var universalTarget = universal.SingleOrDefault(row => row.WisdomId == wisdomId);
            if (universalTarget is null)
            {
                universalTarget = new UniversalRecent { WisdomId = wisdomId, Date = nowUtc };
                context.UniversalRecents.Add(universalTarget);
                universal.Add(universalTarget);
            }
            else universalTarget.Date = nowUtc;

            var everydayTarget = everyday.SingleOrDefault(row => row.WisdomId == wisdomId);
            if (everydayTarget is null)
            {
                everydayTarget = new EverydayRecent { WisdomId = wisdomId, Date = nowUtc };
                context.EverydayRecents.Add(everydayTarget);
                everyday.Add(everydayTarget);
            }
            else everydayTarget.Date = nowUtc;

            var religiousToday = todayRows.SingleOrDefault(row => row.Type == WisdomValues.ReligiousCategory);
            if (religiousToday is not null && religiousToday.WisdomId != wisdomId)
            {
                var displaced = religious.SingleOrDefault(row => row.WisdomId == religiousToday.WisdomId);
                if (displaced is not null) { context.ReligiousRecents.Remove(displaced); religious.Remove(displaced); }
            }
            var universalToday = todayRows.SingleOrDefault(row => row.Type == WisdomValues.UniversalCategory);
            if (universalToday is not null && universalToday.WisdomId != wisdomId)
            {
                var displaced = universal.SingleOrDefault(row => row.WisdomId == universalToday.WisdomId);
                if (displaced is not null) { context.UniversalRecents.Remove(displaced); universal.Remove(displaced); }
            }
            var everydayToday = todayRows.SingleOrDefault(row => row.Type == WisdomValues.EverydayCategory);
            if (everydayToday is not null && everydayToday.WisdomId != wisdomId)
            {
                var displaced = everyday.SingleOrDefault(row => row.WisdomId == everydayToday.WisdomId);
                if (displaced is not null) { context.EverydayRecents.Remove(displaced); everyday.Remove(displaced); }
            }

            while (religious.Count > settings.ReligiousRecentsCapacity)
            {
                var oldest = religious.Where(row => row.WisdomId != wisdomId).OrderBy(row => row.Date).ThenBy(row => row.WisdomId).First();
                context.ReligiousRecents.Remove(oldest); religious.Remove(oldest);
            }
            while (universal.Count > settings.UniversalRecentsCapacity)
            {
                var oldest = universal.Where(row => row.WisdomId != wisdomId).OrderBy(row => row.Date).ThenBy(row => row.WisdomId).First();
                context.UniversalRecents.Remove(oldest); universal.Remove(oldest);
            }
            while (everyday.Count > settings.EverydayRecentsCapacity)
            {
                var oldest = everyday.Where(row => row.WisdomId != wisdomId).OrderBy(row => row.Date).ThenBy(row => row.WisdomId).First();
                context.EverydayRecents.Remove(oldest); everyday.Remove(oldest);
            }

            foreach (var type in WisdomValues.AudienceTypes)
            {
                var today = todayRows.SingleOrDefault(row => row.Type == type);
                if (today is null)
                    context.Today.Add(new Today { Type = type, WisdomId = wisdomId, Date = nowUtc });
                else
                {
                    today.WisdomId = wisdomId;
                    today.Date = nowUtc;
                }
            }
            await context.SaveChangesAsync(cancellationToken);
            return new ForceSelectionResult(WisdomMutationStatus.Succeeded, nowUtc);
        }, cancellationToken);

    private async Task<T> InTransactionAsync<T>(Guid lockId, Func<Task<T>> operation, CancellationToken cancellationToken)
    {
        if (context.Database.CurrentTransaction is not null)
        {
            await LockAsync(lockId, cancellationToken);
            return await operation();
        }

        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            await LockAsync(lockId, cancellationToken);
            var result = await operation();
            await transaction.CommitAsync(cancellationToken);
            return result;
        });
    }

    private Task LockAsync(Guid id, CancellationToken cancellationToken)
    {
        if (id == Guid.Empty) return SelectionLock.AcquireAsync(context, cancellationToken);
        var bytes = id.ToByteArray();
        return context.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock({BitConverter.ToInt32(bytes, 0)}, {BitConverter.ToInt32(bytes, 4)})",
            cancellationToken);
    }
}
