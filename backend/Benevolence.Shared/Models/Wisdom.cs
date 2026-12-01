namespace Benevolence.Shared.Models;

public sealed class Wisdom
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AuthorId { get; set; }
    public string[] Quote { get; set; } = [];
    public string[]? Elaboration { get; set; }
    public List<FurtherReading> FurtherReading { get; set; } = [];
    public required string Category { get; set; }
    public Guid? SourceSubmissionId { get; init; }
    public string? ContributorName { get; init; }

    public Author Author { get; set; } = null!;
    public ICollection<ReligiousRecent> ReligiousRecents { get; set; } = [];
    public ICollection<UniversalRecent> UniversalRecents { get; set; } = [];
    public ICollection<EverydayRecent> EverydayRecents { get; set; } = [];
    public ICollection<Today> TodaySelections { get; set; } = [];
}
