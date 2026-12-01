namespace Benevolence.Shared.Models;

public sealed class ReligiousRecent
{
    public Guid WisdomId { get; set; }
    public DateTime Date { get; set; } = DateTime.UtcNow;

    public Wisdom Wisdom { get; set; } = null!;
}

public sealed class UniversalRecent
{
    public Guid WisdomId { get; set; }
    public DateTime Date { get; set; } = DateTime.UtcNow;

    public Wisdom Wisdom { get; set; } = null!;
}

public sealed class EverydayRecent
{
    public Guid WisdomId { get; set; }
    public DateTime Date { get; set; } = DateTime.UtcNow;

    public Wisdom Wisdom { get; set; } = null!;
}
