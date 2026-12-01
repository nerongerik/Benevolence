using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;

namespace Benevolence.Shared.Repository;

public interface INotificationRepository
{
    Task<IReadOnlyDictionary<string, Guid>> GetCurrentWisdomIdsAsync(CancellationToken cancellationToken);
    Task<IReadOnlyList<NotificationRecipient>> GetActiveBatchAsync(
        Guid? afterInstallationId,
        int batchSize,
        CancellationToken cancellationToken);
    Task ApplyResultsAsync(IReadOnlyCollection<NotificationSendResult> results, CancellationToken cancellationToken);
}

public sealed class NotificationRepository(BenevolenceContext context) : INotificationRepository
{
    public async Task<IReadOnlyDictionary<string, Guid>> GetCurrentWisdomIdsAsync(CancellationToken cancellationToken) =>
        await context.Today
            .AsNoTracking()
            .ToDictionaryAsync(today => today.Type, today => today.WisdomId, cancellationToken);

    public async Task<IReadOnlyList<NotificationRecipient>> GetActiveBatchAsync(
        Guid? afterInstallationId,
        int batchSize,
        CancellationToken cancellationToken)
    {
        var rows = afterInstallationId is null
            ? await context.Database.SqlQuery<NotificationRecipientRow>($$"""
                SELECT "Id" AS "InstallationId", "FcmToken", "Language",
                    COALESCE(NULLIF("WisdomPreference", ''), 'universal') AS "WisdomPreference",
                    "ReminderMinutes", "TimeZoneId"
                FROM "Consumers"
                WHERE "IsActive" AND "FcmToken" IS NOT NULL
                ORDER BY "Id"
                LIMIT {{batchSize}}
                """).ToListAsync(cancellationToken)
            : await context.Database.SqlQuery<NotificationRecipientRow>($$"""
                SELECT "Id" AS "InstallationId", "FcmToken", "Language",
                    COALESCE(NULLIF("WisdomPreference", ''), 'universal') AS "WisdomPreference",
                    "ReminderMinutes", "TimeZoneId"
                FROM "Consumers"
                WHERE "IsActive" AND "FcmToken" IS NOT NULL AND "Id" > {{afterInstallationId.Value}}
                ORDER BY "Id"
                LIMIT {{batchSize}}
                """).ToListAsync(cancellationToken);

        return rows.Select(row => new NotificationRecipient(
            row.InstallationId,
            row.FcmToken,
            (Language)row.Language,
            WisdomValues.AudienceTypes.Contains(row.WisdomPreference) ? row.WisdomPreference : WisdomValues.UniversalCategory,
            row.ReminderMinutes,
            row.TimeZoneId)).ToArray();
    }

    public async Task ApplyResultsAsync(
        IReadOnlyCollection<NotificationSendResult> results,
        CancellationToken cancellationToken)
    {
        await ApplyAsync(results.Where(result => result.Status == NotificationSendStatus.Succeeded), """
            UPDATE "Consumers" AS consumer
            SET "DeliveryFailureCount" = 0
            FROM unnest(@ids, @tokens) AS attempted("Id", "Token")
            WHERE consumer."Id" = attempted."Id" AND consumer."FcmToken" = attempted."Token"
            """, cancellationToken);
        await ApplyAsync(results.Where(result => result.Status == NotificationSendStatus.Unregistered), """
            UPDATE "Consumers" AS consumer
            SET "FcmToken" = NULL, "IsActive" = FALSE, "DeliveryFailureCount" = 0
            FROM unnest(@ids, @tokens) AS attempted("Id", "Token")
            WHERE consumer."Id" = attempted."Id" AND consumer."FcmToken" = attempted."Token"
            """, cancellationToken);
        await ApplyAsync(results.Where(result => result.Status == NotificationSendStatus.Failed), """
            UPDATE "Consumers" AS consumer
            SET "DeliveryFailureCount" = LEAST(consumer."DeliveryFailureCount" + 1, 2147483647)
            FROM unnest(@ids, @tokens) AS attempted("Id", "Token")
            WHERE consumer."Id" = attempted."Id" AND consumer."FcmToken" = attempted."Token"
            """, cancellationToken);
    }

    private async Task ApplyAsync(
        IEnumerable<NotificationSendResult> selected,
        string sql,
        CancellationToken cancellationToken)
    {
        var results = selected.ToArray();
        if (results.Length == 0) return;

        var ids = new NpgsqlParameter<Guid[]>("ids", results.Select(result => result.Recipient.InstallationId).ToArray())
        {
            NpgsqlDbType = NpgsqlDbType.Array | NpgsqlDbType.Uuid,
        };
        var tokens = new NpgsqlParameter<string[]>("tokens", results.Select(result => result.Recipient.FcmToken).ToArray())
        {
            NpgsqlDbType = NpgsqlDbType.Array | NpgsqlDbType.Text,
        };
        await context.Database.ExecuteSqlRawAsync(sql, [ids, tokens], cancellationToken);
    }

    private sealed record NotificationRecipientRow(
        Guid InstallationId,
        string FcmToken,
        short Language,
        string WisdomPreference,
        short ReminderMinutes,
        string TimeZoneId);
}
