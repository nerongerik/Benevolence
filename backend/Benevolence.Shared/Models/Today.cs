namespace Benevolence.Shared.Models;

public sealed class Today
{
    public required string Type { get; set; }
    public Guid WisdomId { get; set; }
    public DateTime Date { get; set; } = DateTime.UtcNow;

    public Wisdom Wisdom { get; set; } = null!;
}
