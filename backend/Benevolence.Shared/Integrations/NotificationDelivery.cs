using Benevolence.Shared.Models;
using Benevolence.Shared.Models.Enums;
using Benevolence.Shared.Repository;
using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Benevolence.Shared.Integrations;

public interface INotificationSender
{
    Task<IReadOnlyList<NotificationSendResult>> SendAsync(
        IReadOnlyList<NotificationRecipient> recipients,
        CancellationToken cancellationToken);
}

public interface IWisdomNotificationDelivery
{
    Task<NotificationDeliverySummary> DeliverAsync(
        DateTimeOffset capturedUtc,
        CancellationToken cancellationToken);
}

public sealed class WisdomNotificationDelivery(
    INotificationRepository repository,
    INotificationSender sender,
    ILogger<WisdomNotificationDelivery> logger) : IWisdomNotificationDelivery
{
    public const int RecipientBatchSize = 500;

    public async Task<NotificationDeliverySummary> DeliverAsync(
        DateTimeOffset capturedUtc,
        CancellationToken cancellationToken)
    {
        var timeZones = new Dictionary<string, TimeZoneInfo?>(StringComparer.Ordinal);
        Guid? after = null;
        var active = 0;
        var due = 0;
        var attempted = 0;
        var succeeded = 0;
        var unregistered = 0;
        var failed = 0;
        var invalidTimeZones = 0;

        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var batch = await repository.GetActiveBatchAsync(after, RecipientBatchSize, cancellationToken);
            if (batch.Count == 0) break;
            active += batch.Count;
            after = batch[^1].InstallationId;

            var recipients = new List<NotificationRecipient>(batch.Count);
            foreach (var recipient in batch)
            {
                if (!timeZones.TryGetValue(recipient.TimeZoneId, out var timeZone))
                {
                    try
                    {
                        timeZone = TimeZoneInfo.FindSystemTimeZoneById(recipient.TimeZoneId);
                    }
                    catch (TimeZoneNotFoundException)
                    {
                        timeZone = null;
                    }
                    catch (InvalidTimeZoneException)
                    {
                        timeZone = null;
                    }
                    timeZones[recipient.TimeZoneId] = timeZone;
                }

                if (timeZone is null)
                {
                    invalidTimeZones += 1;
                    continue;
                }
                var scheduledAtUtc = NotificationSchedule.DueTime(capturedUtc, timeZone, recipient.ReminderMinutes);
                if (scheduledAtUtc is not null)
                {
                    recipients.Add(recipient with { ScheduledAtUtc = scheduledAtUtc });
                }
            }

            due += recipients.Count;
            if (recipients.Count > 0)
            {
                IReadOnlyList<NotificationSendResult> results;
                attempted += recipients.Count;
                try
                {
                    results = await sender.SendAsync(recipients, cancellationToken);
                    if (results.Count != recipients.Count)
                        throw new InvalidOperationException("The notification provider returned an incomplete result batch.");
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception error)
                {
                    logger.LogWarning(
                        "Notification provider request failed for {RecipientCount} recipients with category {FailureCategory}",
                        recipients.Count,
                        error is NotificationProviderException provider ? provider.Category : "provider-request");
                    results = recipients.Select(recipient =>
                        new NotificationSendResult(recipient, NotificationSendStatus.Failed, "provider-request")).ToArray();
                }

                await repository.ApplyResultsAsync(results, cancellationToken);
                succeeded += results.Count(result => result.Status == NotificationSendStatus.Succeeded);
                unregistered += results.Count(result => result.Status == NotificationSendStatus.Unregistered);
                failed += results.Count(result => result.Status == NotificationSendStatus.Failed);
            }

            if (batch.Count < RecipientBatchSize) break;
        }

        return new NotificationDeliverySummary(
            active, due, attempted, succeeded, unregistered, failed, invalidTimeZones);
    }
}

public static class NotificationSchedule
{
    public static bool IsUtcMidnightSlot(DateTimeOffset capturedUtc)
    {
        var utc = capturedUtc.ToUniversalTime();
        return utc.Hour == 0 && utc.Minute < 30;
    }

    public static DateTimeOffset? DueTime(
        DateTimeOffset capturedUtc,
        TimeZoneInfo timeZone,
        short reminderMinutes)
    {
        var local = TimeZoneInfo.ConvertTime(capturedUtc, timeZone);
        var lateness = local.TimeOfDay - TimeSpan.FromMinutes(reminderMinutes);
        if (lateness < TimeSpan.Zero || lateness >= TimeSpan.FromMinutes(30)) return null;

        var scheduledAtUtc = capturedUtc.ToUniversalTime() - lateness;
        System.Diagnostics.Debug.Assert(
            TimeZoneInfo.ConvertTime(scheduledAtUtc, timeZone).TimeOfDay == TimeSpan.FromMinutes(reminderMinutes));
        return scheduledAtUtc;
    }
}

public sealed class NotificationProviderException(string category, Exception? innerException = null)
    : Exception(category, innerException)
{
    public string Category { get; } = category;
}

public sealed class FirebaseNotificationSender(
    FirebaseMessaging messaging,
    TimeSpan requestTimeout) : INotificationSender
{
    private const string AndroidPackage = "com.nerongerik.benevolence";
    private const string AndroidChannel = "wisdom";
    private const string AndroidIcon = "notifications_icon";

    public async Task<IReadOnlyList<NotificationSendResult>> SendAsync(
        IReadOnlyList<NotificationRecipient> recipients,
        CancellationToken cancellationToken)
    {
        if (recipients.Count is < 1 or > WisdomNotificationDelivery.RecipientBatchSize)
            throw new ArgumentOutOfRangeException(nameof(recipients));

        var messages = recipients.Select(CreateMessage).ToArray();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(requestTimeout);
        BatchResponse response;
        try
        {
            response = await messaging.SendEachAsync(messages, timeout.Token);
        }
        catch (OperationCanceledException error) when (!cancellationToken.IsCancellationRequested)
        {
            throw new NotificationProviderException("timeout", error);
        }
        catch (FirebaseMessagingException error)
        {
            throw new NotificationProviderException(Category(error.MessagingErrorCode), error);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            throw new NotificationProviderException("transport", error);
        }

        return response.Responses.Select((result, index) =>
        {
            if (result.IsSuccess)
                return new NotificationSendResult(recipients[index], NotificationSendStatus.Succeeded);
            var code = (result.Exception as FirebaseMessagingException)?.MessagingErrorCode;
            return code == MessagingErrorCode.Unregistered
                ? new NotificationSendResult(recipients[index], NotificationSendStatus.Unregistered, "unregistered")
                : new NotificationSendResult(recipients[index], NotificationSendStatus.Failed, Category(code));
        }).ToArray();
    }

    internal static Message CreateMessage(NotificationRecipient recipient)
    {
        var serbian = recipient.Language == Language.SerbianCyrillic;
#pragma warning disable CS0618 // Benevolence stores native FCM registration tokens, not Firebase installation IDs.
        return new Message
        {
            Token = recipient.FcmToken,
            Notification = new FirebaseAdmin.Messaging.Notification
            {
                Title = serbian ? "Свакодневни подсетник" : "Daily Reminder",
                Body = serbian
                    ? "Погледај шта је данашња мудрост спремила за тебе!"
                    : "See what today's wisdom has in store!",
            },
            Data = new Dictionary<string, string> { ["route"] = "wisdom" },
            Android = new AndroidConfig
            {
                CollapseKey = "daily-reminder",
                Priority = Priority.High,
                RestrictedPackageName = AndroidPackage,
                TimeToLive = TimeSpan.FromDays(28),
                Notification = new AndroidNotification
                {
                    ChannelId = AndroidChannel,
                    EventTimestamp = recipient.ScheduledAtUtc?.UtcDateTime
                        ?? throw new InvalidOperationException("A scheduled notification must have an event timestamp."),
                    Icon = AndroidIcon,
                    Tag = "daily-reminder",
                    DefaultVibrateTimings = false,
                    VibrateTimingsMillis = [0, 250, 200, 250],
                },
            },
        };
#pragma warning restore CS0618
    }

    private static string Category(MessagingErrorCode? code) => code switch
    {
        MessagingErrorCode.Unregistered => "unregistered",
        MessagingErrorCode.Unavailable => "unavailable",
        MessagingErrorCode.Internal => "internal",
        MessagingErrorCode.QuotaExceeded => "quota",
        MessagingErrorCode.SenderIdMismatch => "sender-mismatch",
        MessagingErrorCode.ThirdPartyAuthError => "authentication",
        MessagingErrorCode.InvalidArgument => "invalid-argument",
        _ => "unknown",
    };
}

public static class FirebaseNotificationFactory
{
    public static INotificationSender Create(IConfiguration configuration)
    {
        var projectId = configuration["Firebase:ProjectId"]?.Trim();
        if (string.IsNullOrWhiteSpace(projectId))
            throw new InvalidOperationException("Missing required configuration: Firebase:ProjectId.");
        if (!int.TryParse(configuration["Firebase:RequestTimeoutSeconds"] ?? "30", out var timeoutSeconds) ||
            timeoutSeconds is < 1 or > 60)
        {
            throw new InvalidOperationException("Firebase:RequestTimeoutSeconds must be from 1 through 60.");
        }

        try
        {
            var credentialsJson = configuration["Firebase:CredentialsJson"];
            GoogleCredential credential;
            if (string.IsNullOrWhiteSpace(credentialsJson))
            {
                credential = GoogleCredential.GetApplicationDefault();
            }
            else
            {
                using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(credentialsJson));
                var serviceAccount = ServiceAccountCredential.FromServiceAccountData(stream);
                credential = GoogleCredential.FromServiceAccountCredential(serviceAccount);
            }

            var application = FirebaseApp.Create(new AppOptions
            {
                Credential = credential,
                ProjectId = projectId,
            }, $"Benevolence-{Guid.NewGuid():N}");
            return new FirebaseNotificationSender(
                FirebaseMessaging.GetMessaging(application),
                TimeSpan.FromSeconds(timeoutSeconds));
        }
        catch (Exception error)
        {
            throw new InvalidOperationException(
                $"Firebase Admin initialization failed ({error.GetType().Name}). Verify project and credential configuration.",
                error);
        }
    }
}
