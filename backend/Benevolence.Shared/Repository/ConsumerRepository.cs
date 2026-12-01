using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Benevolence.Shared.Repository;

public enum ConsumerMutationStatus
{
    Succeeded,
    TokenConflict,
}

public interface IConsumerRepository
{
    Task<ConsumerMutationStatus> SaveAsync(Consumer consumer, CancellationToken cancellationToken);
    Task SaveWisdomPreferenceAsync(Guid installationId, long mutationVersion, string preference, DateTime nowUtc, CancellationToken cancellationToken);
    Task OptOutAsync(Guid installationId, long mutationVersion, DateTime nowUtc, CancellationToken cancellationToken);
}

public sealed class ConsumerRepository(BenevolenceContext context) : IConsumerRepository
{
    public async Task<ConsumerMutationStatus> SaveAsync(Consumer consumer, CancellationToken cancellationToken)
    {
        try
        {
            await context.Database.ExecuteSqlInterpolatedAsync($$"""
                INSERT INTO "Consumers"
                    ("Id", "MutationVersion", "FcmToken", "Language", "ReminderMinutes", "TimeZoneId", "IsActive", "LastSeenAtUtc", "DeliveryFailureCount")
                VALUES
                    ({{consumer.Id}}, {{consumer.MutationVersion}}, {{consumer.FcmToken}}, {{(short)consumer.Language}}, {{consumer.ReminderMinutes}}, {{consumer.TimeZoneId}}, {{consumer.IsActive}}, {{consumer.LastSeenAtUtc}}, 0)
                ON CONFLICT ("Id") DO UPDATE SET
                    "MutationVersion" = EXCLUDED."MutationVersion",
                    "FcmToken" = EXCLUDED."FcmToken",
                    "Language" = EXCLUDED."Language",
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
            return ConsumerMutationStatus.Succeeded;
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.UniqueViolation &&
                                               error.ConstraintName == "IX_Consumers_FcmToken")
        {
            return ConsumerMutationStatus.TokenConflict;
        }
    }

    public Task SaveWisdomPreferenceAsync(
        Guid installationId,
        long mutationVersion,
        string preference,
        DateTime nowUtc,
        CancellationToken cancellationToken) =>
        context.Database.ExecuteSqlInterpolatedAsync($$"""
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

    public Task OptOutAsync(Guid installationId, long mutationVersion, DateTime nowUtc, CancellationToken cancellationToken) =>
        context.Database.ExecuteSqlInterpolatedAsync($$"""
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

}
