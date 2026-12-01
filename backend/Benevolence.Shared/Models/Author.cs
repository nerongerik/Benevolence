namespace Benevolence.Shared.Models;

public sealed class Author
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string[] Name { get; set; } = [];
    public List<AuthorImage> Images { get; set; } = [];
    public long LastImageNumber { get; set; }

    public List<Wisdom> Wisdoms { get; set; } = [];
    public List<Submission> PendingSubmissions { get; set; } = [];
}
