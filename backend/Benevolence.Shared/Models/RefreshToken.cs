namespace Benevolence.Shared.Models;

public sealed class RefreshToken
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EditorId { get; set; }
    public Guid FamilyId { get; set; }
    public required string TokenDigest { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? ConsumedAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public Guid? ReplacedByTokenId { get; set; }

    public Editor Editor { get; set; } = null!;
    public RefreshToken? ReplacedByToken { get; set; }
}
