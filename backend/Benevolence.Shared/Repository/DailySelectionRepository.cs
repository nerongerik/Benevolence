using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Microsoft.EntityFrameworkCore;

namespace Benevolence.Shared.Repository;

public interface IDailySelectionRepository
{
    Task<DailySelectionResult> SelectAsync(
        SelectionSettings settings,
        Func<DateTime> utcNow,
        Random random,
        CancellationToken cancellationToken);
}

public sealed class DailySelectionRepository(BenevolenceContext context) : IDailySelectionRepository
{
    public Task<DailySelectionResult> SelectAsync(
        SelectionSettings settings,
        Func<DateTime> utcNow,
        Random random,
        CancellationToken cancellationToken)
    {
        DateTime? capturedNowUtc = null;
        if (context.Database.CurrentTransaction is not null)
            return SelectInCurrentTransactionAsync(settings, CaptureNow, random, cancellationToken);

        var strategy = context.Database.CreateExecutionStrategy();
        return strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            await SelectionLock.AcquireAsync(context, cancellationToken);
            var result = await SelectLockedAsync(settings, CaptureNow(), random, cancellationToken);
            if (result.Status is DailySelectionStatus.Selected or DailySelectionStatus.Preserved)
                await transaction.CommitAsync(cancellationToken);
            else
                await transaction.RollbackAsync(cancellationToken);
            return result;
        });

        DateTime CaptureNow() => capturedNowUtc ??= utcNow();
    }

    private async Task<DailySelectionResult> SelectInCurrentTransactionAsync(
        SelectionSettings settings,
        Func<DateTime> captureNow,
        Random random,
        CancellationToken cancellationToken)
    {
        await SelectionLock.AcquireAsync(context, cancellationToken);
        return await SelectLockedAsync(settings, captureNow(), random, cancellationToken);
    }

    private async Task<DailySelectionResult> SelectLockedAsync(
        SelectionSettings settings,
        DateTime nowUtc,
        Random random,
        CancellationToken cancellationToken)
    {
        var todayRows = await context.Today
            .FromSqlRaw("SELECT * FROM \"Today\" FOR UPDATE")
            .ToListAsync(cancellationToken);
        var wisdoms = await context.Database
            .SqlQueryRaw<SelectionWisdom>("SELECT \"Id\", \"Category\" FROM \"Wisdoms\" ORDER BY \"Id\" FOR KEY SHARE")
            .ToListAsync(cancellationToken);
        var religiousRecents = await context.ReligiousRecents
            .FromSqlRaw("SELECT * FROM \"ReligiousRecents\" FOR UPDATE")
            .ToListAsync(cancellationToken);
        var universalRecents = await context.UniversalRecents
            .FromSqlRaw("SELECT * FROM \"UniversalRecents\" FOR UPDATE")
            .ToListAsync(cancellationToken);
        var everydayRecents = await context.EverydayRecents
            .FromSqlRaw("SELECT * FROM \"EverydayRecents\" FOR UPDATE")
            .ToListAsync(cancellationToken);

        var decisions = new List<(string Type, Today? Today, DailySelectionDecision Decision)>();
        foreach (var type in WisdomValues.AudienceTypes)
        {
            var today = todayRows.SingleOrDefault(row => row.Type == type);
            if (DailySelectionPolicy.ShouldPreserve(today, nowUtc))
            {
                decisions.Add((type, today, new DailySelectionDecision(
                    DailySelectionStatus.Preserved, today!.WisdomId)));
                continue;
            }

            var recents = type switch
            {
                WisdomValues.ReligiousCategory => religiousRecents.Select(row => new SelectionRecent(row.WisdomId, row.Date)).ToArray(),
                WisdomValues.UniversalCategory => universalRecents.Select(row => new SelectionRecent(row.WisdomId, row.Date)).ToArray(),
                _ => everydayRecents.Select(row => new SelectionRecent(row.WisdomId, row.Date)).ToArray(),
            };
            var decision = DailySelectionPolicy.Decide(type, wisdoms, recents, settings.CapacityFor(type), random);
            if (decision.Status != DailySelectionStatus.Selected)
                return new DailySelectionResult(decision.Status, Error: decision.Error);
            decisions.Add((type, today, decision));
        }

        foreach (var item in decisions.Where(item => item.Decision.Status == DailySelectionStatus.Selected))
        {
            var selectedId = item.Decision.WisdomId!.Value;
            ApplyRecent(item.Type, selectedId, nowUtc, item.Decision.EvictedWisdomIds,
                religiousRecents, universalRecents, everydayRecents);
            if (item.Today is null)
                context.Today.Add(new Today { Type = item.Type, WisdomId = selectedId, Date = nowUtc });
            else
            {
                item.Today.WisdomId = selectedId;
                item.Today.Date = nowUtc;
            }
        }

        await context.SaveChangesAsync(cancellationToken);
        var selections = decisions.Select(item => new AudienceSelectionResult(
            item.Type,
            item.Decision.Status,
            item.Decision.WisdomId!.Value,
            item.Decision.Status == DailySelectionStatus.Preserved ? item.Today!.Date : nowUtc)).ToArray();
        return new DailySelectionResult(
            selections.Any(item => item.Status == DailySelectionStatus.Selected)
                ? DailySelectionStatus.Selected
                : DailySelectionStatus.Preserved,
            selections);
    }

    private void ApplyRecent(
        string type,
        Guid selectedId,
        DateTime nowUtc,
        IReadOnlySet<Guid> evicted,
        IReadOnlyCollection<ReligiousRecent> religious,
        IReadOnlyCollection<UniversalRecent> universal,
        IReadOnlyCollection<EverydayRecent> everyday)
    {
        switch (type)
        {
            case WisdomValues.ReligiousCategory:
                context.ReligiousRecents.RemoveRange(religious.Where(row => evicted.Contains(row.WisdomId)));
                context.ReligiousRecents.Add(new ReligiousRecent { WisdomId = selectedId, Date = nowUtc });
                break;
            case WisdomValues.UniversalCategory:
                context.UniversalRecents.RemoveRange(universal.Where(row => evicted.Contains(row.WisdomId)));
                context.UniversalRecents.Add(new UniversalRecent { WisdomId = selectedId, Date = nowUtc });
                break;
            default:
                context.EverydayRecents.RemoveRange(everyday.Where(row => evicted.Contains(row.WisdomId)));
                context.EverydayRecents.Add(new EverydayRecent { WisdomId = selectedId, Date = nowUtc });
                break;
        }
    }
}

public sealed record SelectionWisdom(Guid Id, string Category);
internal sealed record SelectionRecent(Guid WisdomId, DateTime Date);

internal sealed record DailySelectionDecision(
    DailySelectionStatus Status,
    Guid? WisdomId = null,
    IReadOnlySet<Guid>? Evicted = null,
    string? Error = null)
{
    public IReadOnlySet<Guid> EvictedWisdomIds { get; } = Evicted ?? new HashSet<Guid>();
}

internal static class DailySelectionPolicy
{
    public static bool ShouldPreserve(Today? today, DateTime nowUtc) => today is not null && nowUtc <= today.Date;

    public static DailySelectionDecision Decide(
        string audienceType,
        IReadOnlyCollection<SelectionWisdom> wisdoms,
        IReadOnlyCollection<SelectionRecent> recents,
        int capacity,
        Random random)
    {
        var candidates = wisdoms
            .Where(wisdom => WisdomValues.IsEligible(audienceType, wisdom.Category))
            .DistinctBy(wisdom => wisdom.Id)
            .ToArray();
        if (candidates.Length == 0)
            return new(DailySelectionStatus.NoContent, Error: $"No wisdom is eligible for the {audienceType} audience.");
        if (capacity < 1 || capacity >= candidates.Length)
        {
            var key = char.ToUpperInvariant(audienceType[0]) + audienceType[1..];
            return new(DailySelectionStatus.InvalidState, Error:
                $"Selection:{key}RecentsCapacity must be positive and below the {audienceType} candidate population ({candidates.Length}).");
        }

        var recentIds = recents.Select(recent => recent.WisdomId).ToHashSet();
        if (candidates.All(wisdom => recentIds.Contains(wisdom.Id)))
            return new(DailySelectionStatus.InvalidState, Error: $"No {audienceType} audience wisdom is eligible outside its recent queue.");

        var primary = candidates.Where(wisdom => wisdom.Category == audienceType).ToArray();
        var universal = candidates.Where(wisdom => wisdom.Category == WisdomValues.UniversalCategory).ToArray();
        Guid selectedId;
        while (true)
        {
            var pool = audienceType == WisdomValues.UniversalCategory
                ? candidates
                : random.Next(4) == 0 ? universal : primary;
            if (pool.Length == 0)
                continue;

            selectedId = pool[random.Next(pool.Length)].Id;
            if (!recentIds.Contains(selectedId))
                break;
        }
        var evicted = recents
            .OrderBy(recent => recent.Date)
            .ThenBy(recent => recent.WisdomId)
            .Take(Math.Max(0, recents.Count + 1 - capacity))
            .Select(recent => recent.WisdomId)
            .ToHashSet();
        return new(DailySelectionStatus.Selected, selectedId, evicted);
    }
}
