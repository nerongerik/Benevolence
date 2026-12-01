using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models;

public sealed class Consumer
{
    public Guid Id { get; set; }
    public string? FcmToken { get; set; }
    public Language Language { get; set; } = Language.English;
    public string WisdomPreference { get; set; } = WisdomValues.UniversalCategory;
    public short ReminderMinutes { get; set; }
    public required string TimeZoneId { get; set; }
    public bool IsActive { get; set; }
    public DateTime LastSeenAtUtc { get; set; } = DateTime.UtcNow;
    public int DeliveryFailureCount { get; set; }
    public long MutationVersion { get; set; }
}
