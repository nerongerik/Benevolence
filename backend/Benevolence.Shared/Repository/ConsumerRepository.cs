using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Benevolence.Shared.Repository;

public enum ConsumerMutationStatus
{
    Succeeded,
    Stale,
    TokenConflict,
}

public sealed record ConsumerMutationResult(ConsumerMutationStatus Status, long MutationVersion);

public interface IConsumerRepository
{
    Task<ConsumerMutationResult> SaveAsync(Consumer consumer, bool updateWisdomPreference, CancellationToken cancellationToken);
    Task<ConsumerMutationResult> SaveWisdomPreferenceAsync(Guid installationId, long mutationVersion, string preference, DateTime nowUtc, CancellationToken cancellationToken);
    Task<ConsumerMutationResult> OptOutAsync(Guid installationId, long mutationVersion, DateTime nowUtc, CancellationToken cancellationToken);
}

public sealed class ConsumerRepository(BenevolenceContext context) : IConsumerRepository
{
    public async Task<ConsumerMutationResult> SaveAsync(Consumer consumer, bool updateWisdomPreference, CancellationToken cancellationToken)
    {
        try
        {
            return await context.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
                if (consumer.FcmToken is not null)
                {
                    // A reinstallation can receive an existing FCM token. The newest owner wins.
                    await context.Database.ExecuteSqlInterpolatedAsync(
                        $"SELECT pg_advisory_xact_lock(hashtextextended({consumer.FcmToken}, 0))", cancellationToken);
                    await context.Database.ExecuteSqlInterpolatedAsync($$"""
                        DELETE FROM "Consumers"
                        WHERE "FcmToken" = {{consumer.FcmToken}} AND "Id" <> {{consumer.Id}}
                        """, cancellationToken);
                }

                var changed = await context.Database.ExecuteSqlInterpolatedAsync($$"""
                    INSERT INTO "Consumers"
                        ("Id", "MutationVersion", "FcmToken", "Language", "WisdomPreference", "ReminderMinutes", "TimeZoneId", "IsActive", "LastSeenAtUtc", "DeliveryFailureCount")
                    VALUES
                        ({{consumer.Id}}, {{consumer.MutationVersion}}, {{consumer.FcmToken}}, {{(short)consumer.Language}}, {{consumer.WisdomPreference}}, {{consumer.ReminderMinutes}}, {{consumer.TimeZoneId}}, {{consumer.IsActive}}, {{consumer.LastSeenAtUtc}}, 0)
                    ON CONFLICT ("Id") DO UPDATE SET
                        "MutationVersion" = EXCLUDED."MutationVersion",
                        "FcmToken" = EXCLUDED."FcmToken",
                        "Language" = EXCLUDED."Language",
                        "WisdomPreference" = CASE WHEN {{updateWisdomPreference}} THEN EXCLUDED."WisdomPreference" ELSE "Consumers"."WisdomPreference" END,
                        "ReminderMinutes" = EXCLUDED."ReminderMinutes",
                        "TimeZoneId" = EXCLUDED."TimeZoneId",
                        "IsActive" = EXCLUDED."IsActive",
                        "LastSeenAtUtc" = EXCLUDED."LastSeenAtUtc",
                        "DeliveryFailureCount" = CASE
                            WHEN "Consumers"."FcmToken" IS DISTINCT FROM EXCLUDED."FcmToken" THEN 0
                            ELSE "Consumers"."DeliveryFailureCount"
                        END
                    WHERE "Consumers"."MutationVersion" < EXCLUDED."MutationVersion"
                    """, cancellationToken);
                if (changed == 0)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return new ConsumerMutationResult(ConsumerMutationStatus.Stale,
                        await CurrentVersionAsync(consumer.Id, cancellationToken));
                }
                await transaction.CommitAsync(cancellationToken);
                return new ConsumerMutationResult(ConsumerMutationStatus.Succeeded, consumer.MutationVersion);
            });
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.UniqueViolation &&
                                               error.ConstraintName == "IX_Consumers_FcmToken")
        {
            return new ConsumerMutationResult(ConsumerMutationStatus.TokenConflict, 0);
        }
    }

    public async Task<ConsumerMutationResult> SaveWisdomPreferenceAsync(
        Guid installationId, long mutationVersion, string preference, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var changed = await context.Database.ExecuteSqlInterpolatedAsync($$"""
            INSERT INTO "Consumers"
                ("Id", "MutationVersion", "FcmToken", "Language", "WisdomPreference", "ReminderMinutes", "TimeZoneId", "IsActive", "LastSeenAtUtc", "DeliveryFailureCount")
            VALUES
                ({{installationId}}, {{mutationVersion}}, NULL, 0, {{preference}}, 0, 'Etc/UTC', FALSE, {{nowUtc}}, 0)
            ON CONFLICT ("Id") DO UPDATE SET
                "MutationVersion" = EXCLUDED."MutationVersion",
                "WisdomPreference" = EXCLUDED."WisdomPreference",
                "LastSeenAtUtc" = EXCLUDED."LastSeenAtUtc"
            WHERE "Consumers"."MutationVersion" < EXCLUDED."MutationVersion"
            """, cancellationToken);
        return await ResultAsync(changed, installationId, mutationVersion, cancellationToken);
    }

    public async Task<ConsumerMutationResult> OptOutAsync(Guid installationId, long mutationVersion, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var changed = await context.Database.ExecuteSqlInterpolatedAsync($$"""
            INSERT INTO "Consumers"
                ("Id", "MutationVersion", "FcmToken", "Language", "ReminderMinutes", "TimeZoneId", "IsActive", "LastSeenAtUtc", "DeliveryFailureCount")
            VALUES
                ({{installationId}}, {{mutationVersion}}, NULL, 0, 0, 'Etc/UTC', FALSE, {{nowUtc}}, 0)
            ON CONFLICT ("Id") DO UPDATE SET
                "MutationVersion" = EXCLUDED."MutationVersion",
                "FcmToken" = NULL,
                "IsActive" = FALSE,
                "LastSeenAtUtc" = EXCLUDED."LastSeenAtUtc",
                "DeliveryFailureCount" = 0
            WHERE "Consumers"."MutationVersion" < EXCLUDED."MutationVersion"
            """, cancellationToken);
        return await ResultAsync(changed, installationId, mutationVersion, cancellationToken);
    }

    private async Task<ConsumerMutationResult> ResultAsync(int changed, Guid id, long requestedVersion, CancellationToken cancellationToken) =>
        changed > 0
            ? new(ConsumerMutationStatus.Succeeded, requestedVersion)
            : new(ConsumerMutationStatus.Stale, await CurrentVersionAsync(id, cancellationToken));

    private async Task<long> CurrentVersionAsync(Guid id, CancellationToken cancellationToken) =>
        await context.Consumers.AsNoTracking().Where(consumer => consumer.Id == id)
            .Select(consumer => consumer.MutationVersion).SingleOrDefaultAsync(cancellationToken);
}
