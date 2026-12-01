using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Models.Enums;
using Benevolence.Shared.Repository;

namespace Benevolence.API.Service;

public enum ConsumerOperationStatus
{
    Succeeded,
    Invalid,
    TokenConflict,
}

public sealed record ConsumerOperationResult(
    ConsumerOperationStatus Status,
    ConsumerStateResponse? Value = null,
    string? Error = null);

public sealed record ConsumerWisdomPreferenceOperationResult(
    ConsumerOperationStatus Status,
    ConsumerWisdomPreferenceResponse? Value = null,
    string? Error = null);

public interface IConsumerService
{
    Task<ConsumerOperationResult> SaveAsync(SaveConsumerRequest request, CancellationToken cancellationToken);
    Task<ConsumerWisdomPreferenceOperationResult> SaveWisdomPreferenceAsync(
        SaveConsumerWisdomPreferenceRequest request,
        CancellationToken cancellationToken);
    Task<ConsumerOperationResult> OptOutAsync(OptOutConsumerRequest request, CancellationToken cancellationToken);
}

public sealed class ConsumerService(IConsumerRepository repository, TimeProvider timeProvider) : IConsumerService
{
    public const int MaximumTokenLength = 4096;
    public const int MaximumTimeZoneLength = 255;

    public async Task<ConsumerOperationResult> SaveAsync(
        SaveConsumerRequest request,
        CancellationToken cancellationToken)
    {
        var error = Validate(request, out var token, out var timeZoneId);
        if (error is not null)
        {
            return new(ConsumerOperationStatus.Invalid, Error: error);
        }

        var consumer = new Consumer
        {
            Id = request.InstallationId,
            MutationVersion = request.MutationVersion,
            FcmToken = token,
            Language = request.Language,
            ReminderMinutes = request.ReminderMinutes,
            TimeZoneId = timeZoneId!,
            IsActive = request.IsActive,
            LastSeenAtUtc = timeProvider.GetUtcNow().UtcDateTime,
        };
        var status = await repository.SaveAsync(consumer, cancellationToken);
        return status == ConsumerMutationStatus.TokenConflict
            ? new(ConsumerOperationStatus.TokenConflict, Error: "The notification token is already registered to another installation.")
            : new(ConsumerOperationStatus.Succeeded, new ConsumerStateResponse(consumer.IsActive));
    }

    public async Task<ConsumerWisdomPreferenceOperationResult> SaveWisdomPreferenceAsync(
        SaveConsumerWisdomPreferenceRequest request,
        CancellationToken cancellationToken)
    {
        if (request.InstallationId == Guid.Empty || request.MutationVersion < 1)
        {
            return new(ConsumerOperationStatus.Invalid, Error: "Installation ID and a positive mutation version are required.");
        }
        if (!WisdomValues.Categories.Contains(request.Preference))
        {
            return new(ConsumerOperationStatus.Invalid, Error: "Preference must be religious, everyday, or universal.");
        }

        await repository.SaveWisdomPreferenceAsync(
            request.InstallationId,
            request.MutationVersion,
            request.Preference,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
        return new(ConsumerOperationStatus.Succeeded, new ConsumerWisdomPreferenceResponse(request.Preference));
    }

    public async Task<ConsumerOperationResult> OptOutAsync(OptOutConsumerRequest request, CancellationToken cancellationToken)
    {
        if (request.InstallationId == Guid.Empty || request.MutationVersion < 1)
        {
            return new(ConsumerOperationStatus.Invalid, Error: "Installation ID and a positive mutation version are required.");
        }
        await repository.OptOutAsync(
            request.InstallationId, request.MutationVersion, timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        return new(ConsumerOperationStatus.Succeeded, new ConsumerStateResponse(false));
    }

    private static string? Validate(SaveConsumerRequest request, out string? token, out string? timeZoneId)
    {
        token = request.FcmToken?.Trim();
        timeZoneId = request.TimeZoneId?.Trim();
        if (request.InstallationId == Guid.Empty) return "Installation ID must be a nonempty UUID.";
        if (request.MutationVersion < 1) return "Mutation version must be positive.";
        if (!Enum.IsDefined(request.Language)) return "Language must be English or Serbian Cyrillic.";
        if (request.ReminderMinutes is < 0 or > 1410 || request.ReminderMinutes % 30 != 0)
        {
            return "Reminder time must be a half-hour value from 00:00 through 23:30.";
        }
        if (string.IsNullOrWhiteSpace(timeZoneId) || timeZoneId.Length > MaximumTimeZoneLength ||
            !IsSupportedIanaTimeZone(timeZoneId))
        {
            return "Time zone must be a supported IANA identifier.";
        }
        if (request.FcmToken is not null && string.IsNullOrWhiteSpace(token)) return "Notification token cannot be blank.";
        if (token?.Length > MaximumTokenLength) return $"Notification token cannot exceed {MaximumTokenLength} characters.";
        if (request.IsActive != !string.IsNullOrWhiteSpace(token))
        {
            return "Active notification registration requires a nonblank token; inactive registration requires no token.";
        }

        return null;
    }

    internal static bool IsSupportedIanaTimeZone(string value)
    {
        if (!TimeZoneInfo.TryConvertIanaIdToWindowsId(value, out _)) return false;
        try
        {
            _ = TimeZoneInfo.FindSystemTimeZoneById(value);
            return true;
        }
        catch (TimeZoneNotFoundException)
        {
            return false;
        }
        catch (InvalidTimeZoneException)
        {
            return false;
        }
    }
}
