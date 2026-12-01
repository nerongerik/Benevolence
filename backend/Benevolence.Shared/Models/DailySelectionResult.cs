namespace Benevolence.Shared.Models;

public enum DailySelectionStatus
{
    Selected,
    Preserved,
    NoContent,
    InvalidState,
}

public sealed record DailySelectionResult(
    DailySelectionStatus Status,
    IReadOnlyList<AudienceSelectionResult>? Selections = null,
    string? Error = null);

public sealed record AudienceSelectionResult(
    string AudienceType,
    DailySelectionStatus Status,
    Guid WisdomId,
    DateTime SelectedAtUtc);
