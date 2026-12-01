using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models;

public sealed record NotificationRecipient(
    Guid InstallationId,
    string FcmToken,
    Language Language,
    string WisdomPreference,
    short ReminderMinutes,
    string TimeZoneId,
    Guid? CurrentWisdomId = null);

public enum NotificationSendStatus
{
    Succeeded,
    Unregistered,
    Failed,
}

public sealed record NotificationSendResult(
    NotificationRecipient Recipient,
    NotificationSendStatus Status,
    string? FailureCategory = null);

public sealed record NotificationDeliverySummary(
    int ActiveRecipients,
    int DueRecipients,
    int Attempted,
    int Succeeded,
    int Unregistered,
    int Failed,
    int InvalidTimeZones,
    int MissingCurrentSelections)
{
    public bool HasOperationalFailure => Failed > 0 || InvalidTimeZones > 0 || MissingCurrentSelections > 0;
}
