using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models;

public sealed class Editor
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Username { get; set; }
    public required string Email { get; set; }
    public required string PasswordHash { get; set; }
    public Language Language { get; set; } = Language.English;

    public List<RefreshToken> RefreshTokens { get; set; } = [];
    public List<Inbox> InboxEntries { get; set; } = [];
}
