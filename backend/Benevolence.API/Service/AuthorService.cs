using System.Security.Cryptography;
using System.Text;
using Benevolence.Shared.Integrations;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Benevolence.Shared.Repository;
using Microsoft.IdentityModel.Tokens;
using SkiaSharp;

namespace Benevolence.API.Service;

public enum AuthorOperationStatus
{
    Succeeded,
    NotFound,
    Conflict,
    Invalid,
    ProviderUnavailable,
    CleanupUncertain,
}

public sealed record AuthorOperationResult<T>(AuthorOperationStatus Status, T? Value = default, string? Error = null);

public interface IAuthorService
{
    Task<PagedResponse<AuthorListItemResponse>> ListAsync(
        string search, string usage, string sort, string direction, int page, int pageSize, CancellationToken cancellationToken);
    Task<AuthorDetailResponse?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<AuthorOperationResult<PreparedAuthorUploadsResponse>> PrepareCreateAsync(
        PrepareAuthorUploadsRequest request, CancellationToken cancellationToken);
    Task<AuthorOperationResult<AuthorDetailResponse>> CreateAsync(
        CreateAuthorRequest request, CancellationToken cancellationToken);
    Task<AuthorOperationResult<bool>> CancelCreateAsync(
        CancelPreparedAuthorRequest request, CancellationToken cancellationToken);
    Task<AuthorOperationResult<AuthorDetailResponse>> UpdateAsync(Guid id, UpdateAuthorRequest request, CancellationToken cancellationToken);
    Task<AuthorOperationResult<IReadOnlyList<AuthorImageUploadResponse>>> CreateImageUploadsAsync(
        Guid id, IReadOnlyList<long> lengths, CancellationToken cancellationToken);
    Task<AuthorOperationResult<AuthorDetailResponse>> CompleteImageUploadsAsync(
        Guid id, IReadOnlyList<long> numbers, CancellationToken cancellationToken);
    Task<AuthorOperationResult<bool>> CancelImageUploadsAsync(
        Guid id, IReadOnlyList<long> numbers, CancellationToken cancellationToken);
    Task<AuthorOperationResult<RemoveAuthorImageResponse>> RemoveImageAsync(Guid id, long number, CancellationToken cancellationToken);
    Task<AuthorOperationResult<bool>> DeleteAsync(Guid id, CancellationToken cancellationToken);
}

public sealed class AuthorService(
    IAuthorRepository repository,
    IR2Handler r2,
    R2Settings r2Settings,
    AuthTokenSettings tokenSettings,
    TimeProvider timeProvider,
    ILogger<AuthorService> logger) : IAuthorService
{
    public const int DefaultPageSize = 20;
    public const int MaximumPageSize = 100;
    public const int MaximumSearchLength = 200;
    public const int MaximumNameLength = 200;
    public const int MaximumFilesPerRequest = 5;
    public const long MaximumFileBytes = 10 * 1024 * 1024;
    public const long MaximumRequestFileBytes = 25 * 1024 * 1024;
    public const int MinimumDimension = 512;
    public const int MaximumDimension = 6000;
    public const long MaximumPixels = 24_000_000;

    private static readonly HashSet<string> Usages = ["all", "used", "unused"];
    private static readonly HashSet<string> Sorts = ["nameEnglish", "nameSerbian"];
    private static readonly HashSet<string> Directions = ["asc", "desc"];

    public async Task<PagedResponse<AuthorListItemResponse>> ListAsync(
        string search, string usage, string sort, string direction, int page, int pageSize, CancellationToken cancellationToken)
    {
        search = search.Trim();
        if (search.Length > MaximumSearchLength) throw new ArgumentException("Search is too long.", nameof(search));
        if (!Usages.Contains(usage)) throw new ArgumentException("Usage must be all, used, or unused.", nameof(usage));
        if (!Sorts.Contains(sort)) throw new ArgumentException("Sort must be nameEnglish or nameSerbian.", nameof(sort));
        if (!Directions.Contains(direction)) throw new ArgumentException("Direction must be asc or desc.", nameof(direction));
        ArgumentOutOfRangeException.ThrowIfLessThan(page, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(pageSize, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(pageSize, MaximumPageSize);

        var (items, totalCount) = await repository.ListAsync(
            search, usage, sort, direction == "desc", page, pageSize, cancellationToken);
        return new PagedResponse<AuthorListItemResponse>(items, page, pageSize, totalCount);
    }

    public async Task<AuthorDetailResponse?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var author = await repository.GetAsync(id, cancellationToken);
        return author is null ? null : Detail(author);
    }

    public async Task<AuthorOperationResult<AuthorDetailResponse>> UpdateAsync(
        Guid id, UpdateAuthorRequest request, CancellationToken cancellationToken)
    {
        var names = ValidatedName(request.Name);
        var status = await repository.UpdateNameAsync(id, names, cancellationToken);
        if (status == AuthorMutationStatus.NotFound) return new(AuthorOperationStatus.NotFound);
        var detail = await GetAsync(id, cancellationToken);
        return new(AuthorOperationStatus.Succeeded, detail!);
    }

    public async Task<AuthorOperationResult<IReadOnlyList<AuthorImageUploadResponse>>> CreateImageUploadsAsync(
        Guid id, IReadOnlyList<long> lengths, CancellationToken cancellationToken)
    {
        var validationError = ValidateLengths(lengths);
        if (validationError is not null) return new(AuthorOperationStatus.Invalid, Error: validationError);
        var finalNumber = await repository.AllocateImageNumbersAsync(id, lengths.Count, cancellationToken);
        if (!finalNumber.HasValue) return new(AuthorOperationStatus.NotFound);

        var firstNumber = finalNumber.Value - lengths.Count + 1;
        var uploads = new List<AuthorImageUploadResponse>(lengths.Count);
        try
        {
            for (var index = 0; index < lengths.Count; index++)
            {
                var number = firstNumber + index;
                var signed = await r2.CreateUploadUrlAsync(Key(id, number), cancellationToken);
                uploads.Add(new AuthorImageUploadResponse(number, signed.Url, signed.ExpiresAtUtc));
            }
            return new(AuthorOperationStatus.Succeeded, uploads);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("R2 author upload signing failed for {AuthorId}: {ErrorType}", id, error.GetType().Name);
            return new(AuthorOperationStatus.ProviderUnavailable, Error: "The image upload could not be authorized. Try again.");
        }
    }

    public async Task<AuthorOperationResult<AuthorDetailResponse>> CompleteImageUploadsAsync(
        Guid id, IReadOnlyList<long> numbers, CancellationToken cancellationToken)
    {
        await using var imageLock = await repository.AcquireImageLockAsync(id, cancellationToken);
        return await CompleteImageUploadsLockedAsync(id, numbers, cancellationToken);
    }

    private async Task<AuthorOperationResult<AuthorDetailResponse>> CompleteImageUploadsLockedAsync(
        Guid id, IReadOnlyList<long> numbers, CancellationToken cancellationToken)
    {
        var validationError = ValidateNumbers(numbers);
        if (validationError is not null) return new(AuthorOperationStatus.Invalid, Error: validationError);
        var author = await repository.GetAsync(id, cancellationToken);
        if (author is null) return new(AuthorOperationStatus.NotFound);
        if (numbers.Any(number => number > author.LastImageNumber))
        {
            return new(AuthorOperationStatus.Invalid, Error: "An image upload number was not allocated for this author.");
        }

        var images = numbers.Select(number => Image(id, number)).ToArray();
        var existingKeys = author.Images.Select(image => image.Key).ToHashSet(StringComparer.Ordinal);
        if (images.All(image => existingKeys.Contains(image.Key))) return new(AuthorOperationStatus.Succeeded, Detail(author));
        if (images.Any(image => existingKeys.Contains(image.Key)))
        {
            return new(AuthorOperationStatus.Conflict, Error: "The image upload was already completed inconsistently.");
        }

        var verified = await VerifyUploadedImagesAsync(id, images, cancellationToken);
        if (verified is not null) return new(verified.Value.Status, Error: verified.Value.Error);
        try
        {
            var status = await repository.AddImagesAsync(id, images, cancellationToken);
            if (status != AuthorMutationStatus.Succeeded)
            {
                await CleanupIfUnreferencedLockedAsync(id, images);
                return new(status == AuthorMutationStatus.NotFound ? AuthorOperationStatus.NotFound : AuthorOperationStatus.Conflict);
            }
            return new(AuthorOperationStatus.Succeeded, (await GetAsync(id, cancellationToken))!);
        }
        catch
        {
            await CleanupIfUnreferencedLockedAsync(id, images);
            throw;
        }
    }

    public async Task<AuthorOperationResult<bool>> CancelImageUploadsAsync(
        Guid id, IReadOnlyList<long> numbers, CancellationToken cancellationToken)
    {
        var validationError = ValidateNumbers(numbers);
        if (validationError is not null) return new(AuthorOperationStatus.Invalid, Error: validationError);
        await using var imageLock = await repository.AcquireImageLockAsync(id, cancellationToken);
        var author = await repository.GetAsync(id, cancellationToken);
        if (author is null) return new(AuthorOperationStatus.NotFound);
        if (numbers.Any(number => number > author.LastImageNumber))
        {
            return new(AuthorOperationStatus.Invalid, Error: "An image upload number was not allocated for this author.");
        }
        foreach (var image in numbers.Select(number => Image(id, number)))
        {
            await CleanupIfUnreferencedLockedAsync(id, [image]);
        }
        return new(AuthorOperationStatus.Succeeded, true);
    }

    public async Task<AuthorOperationResult<RemoveAuthorImageResponse>> RemoveImageAsync(Guid id, long number, CancellationToken cancellationToken)
    {
        if (number < 1) return new(AuthorOperationStatus.Invalid, Error: "The image number is invalid.");
        var removed = await repository.RemoveImageAsync(id, number, cancellationToken);
        if (removed.Status == AuthorMutationStatus.NotFound) return new(AuthorOperationStatus.NotFound);
        if (removed.Status == AuthorMutationStatus.Conflict)
        {
            return new(AuthorOperationStatus.Conflict, Error: "An author must keep at least one image.");
        }

        try
        {
            await r2.DeleteAsync(removed.Image!.Key, cancellationToken);
            return new(AuthorOperationStatus.Succeeded, new RemoveAuthorImageResponse(true, false));
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("R2 author image removal failed for {AuthorId}/{ImageNumber}: {ErrorType}", id, number, error.GetType().Name);
            try
            {
                await r2.DeleteAsync(removed.Image!.Key, CancellationToken.None);
                return new(AuthorOperationStatus.Succeeded, new RemoveAuthorImageResponse(true, false));
            }
            catch (Exception cleanupError)
            {
                logger.LogWarning("R2 author image cleanup remains uncertain for {AuthorId}/{ImageNumber}: {ErrorType}", id, number, cleanupError.GetType().Name);
            }
            return new(
                AuthorOperationStatus.CleanupUncertain,
                new RemoveAuthorImageResponse(true, true),
                "The image reference was removed, but storage cleanup could not be confirmed.");
        }
    }

    public async Task<AuthorOperationResult<bool>> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var removed = await repository.DeleteAsync(id, cancellationToken);
        if (removed.Status == AuthorMutationStatus.NotFound) return new(AuthorOperationStatus.NotFound);
        if (removed.Status == AuthorMutationStatus.Conflict)
        {
            return new(AuthorOperationStatus.Conflict, Error:
                "Replace today's wisdom and resolve pending submissions before deleting this author.");
        }

        foreach (var image in removed.Images.Where(image => IsOwnedKey(id, image.Key)))
        {
            try
            {
                await r2.DeleteAsync(image.Key, CancellationToken.None);
            }
            catch (Exception error)
            {
                logger.LogWarning("R2 cleanup failed after author deletion for {AuthorId}: {ErrorType}", id, error.GetType().Name);
            }
        }
        return new(AuthorOperationStatus.Succeeded, true);
    }

    public async Task<AuthorOperationResult<PreparedAuthorUploadsResponse>> PrepareCreateAsync(
        PrepareAuthorUploadsRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            ValidatedName(request.Name);
        }
        catch (ArgumentException error)
        {
            return new(AuthorOperationStatus.Invalid, Error: error.Message);
        }
        var validationError = ValidateLengths(request.Lengths);
        if (validationError is not null) return new(AuthorOperationStatus.Invalid, Error: validationError);

        var authorId = Guid.CreateVersion7();
        var uploads = new List<AuthorImageUploadResponse>(request.Lengths.Count);
        try
        {
            for (var number = 1; number <= request.Lengths.Count; number++)
            {
                var signed = await r2.CreateUploadUrlAsync(Key(authorId, number), cancellationToken);
                uploads.Add(new AuthorImageUploadResponse(number, signed.Url, signed.ExpiresAtUtc));
            }
            return new(AuthorOperationStatus.Succeeded, new PreparedAuthorUploadsResponse(
                authorId, CreateBinding(authorId, uploads.Count), uploads));
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("R2 new-author upload signing failed for {AuthorId}: {ErrorType}", authorId, error.GetType().Name);
            return new(AuthorOperationStatus.ProviderUnavailable, Error: "The image upload could not be authorized. Try again.");
        }
    }

    public async Task<AuthorOperationResult<AuthorDetailResponse>> CreateAsync(
        CreateAuthorRequest request,
        CancellationToken cancellationToken)
    {
        string[] names;
        try
        {
            names = ValidatedName(request.Name);
        }
        catch (ArgumentException error)
        {
            return new(AuthorOperationStatus.Invalid, Error: error.Message);
        }
        if (request.AuthorId == Guid.Empty || !IsAllocatedSequence(request.Numbers) ||
            !ValidBinding(request.Binding, request.AuthorId, request.Numbers.Count, allowExpired: true))
        {
            return new(AuthorOperationStatus.Invalid, Error: "The prepared author upload is invalid.");
        }

        var author = PreparedAuthor(request.AuthorId, names, request.Numbers);
        await using var imageLock = await repository.AcquireImageLockAsync(author.Id, cancellationToken);
        var existing = await repository.GetAsync(author.Id, cancellationToken);
        if (existing is not null)
        {
            return Matches(existing, author)
                ? new(AuthorOperationStatus.Succeeded, Detail(existing))
                : new(AuthorOperationStatus.Conflict, Error: "This author save identifier is already in use.");
        }
        if (!ValidBinding(request.Binding, request.AuthorId, request.Numbers.Count))
        {
            return new(AuthorOperationStatus.Invalid, Error: "The prepared author upload expired. Prepare fresh uploads.");
        }

        var verified = await VerifyUploadedImagesAsync(author.Id, author.Images, cancellationToken);
        if (verified is not null) return new(verified.Value.Status, Error: verified.Value.Error);
        try
        {
            var status = await repository.CreateAsync(author, cancellationToken);
            if (status == AuthorMutationStatus.Succeeded)
            {
                var saved = await repository.GetAsync(author.Id, cancellationToken);
                if (saved is not null && Matches(saved, author))
                    return new(AuthorOperationStatus.Succeeded, Detail(saved));
            }

            await CleanupIfUnreferencedLockedAsync(author.Id, author.Images);
            return new(AuthorOperationStatus.Conflict, Error: "This author save identifier is already in use.");
        }
        catch (Exception error)
        {
            if (await CleanupIfUnreferencedLockedAsync(author.Id, author.Images) && error is not OperationCanceledException)
            {
                return new(
                    AuthorOperationStatus.Conflict,
                    Error: "The author was not saved and its uploaded images were removed. Prepare fresh uploads and retry.");
            }
            throw;
        }
    }

    public async Task<AuthorOperationResult<bool>> CancelCreateAsync(
        CancelPreparedAuthorRequest request,
        CancellationToken cancellationToken)
    {
        if (request.AuthorId == Guid.Empty || !IsAllocatedSequence(request.Numbers) ||
            !ValidBinding(request.Binding, request.AuthorId, request.Numbers.Count, allowExpired: true))
        {
            return new(AuthorOperationStatus.Invalid, Error: "The prepared author upload is invalid.");
        }
        await using var imageLock = await repository.AcquireImageLockAsync(request.AuthorId, cancellationToken);
        await CleanupIfUnreferencedLockedAsync(
            request.AuthorId,
            request.Numbers.Select(number => Image(request.AuthorId, number)).ToArray());
        return new(AuthorOperationStatus.Succeeded, true);
    }

    private static string[] ValidatedName(IReadOnlyList<string> name)
    {
        if (name.Count != 2 || name.Any(value => string.IsNullOrWhiteSpace(value) || value.Trim().Length > MaximumNameLength))
        {
            throw new ArgumentException($"English and Serbian names are required and may contain at most {MaximumNameLength} characters.", nameof(name));
        }
        return name.Select(value => value.Trim()).ToArray();
    }

    private static string? ValidateLengths(IReadOnlyList<long> lengths)
    {
        if (lengths.Count is < 1 or > MaximumFilesPerRequest)
        {
            return $"Choose between 1 and {MaximumFilesPerRequest} PNG images.";
        }
        if (lengths.Any(length => length is < 1 or > MaximumFileBytes) || lengths.Sum() > MaximumRequestFileBytes)
        {
            return "Each image may be at most 10 MB and the images together at most 25 MB.";
        }
        return null;
    }

    private static string? ValidateNumbers(IReadOnlyList<long> numbers)
    {
        if (numbers.Count is < 1 or > MaximumFilesPerRequest || numbers.Any(number => number < 1) || numbers.Distinct().Count() != numbers.Count)
        {
            return $"Supply between 1 and {MaximumFilesPerRequest} distinct allocated image numbers.";
        }
        return null;
    }

    private async Task<(AuthorOperationStatus Status, string Error)?> VerifyUploadedImagesAsync(
        Guid authorId, IReadOnlyCollection<AuthorImage> images, CancellationToken cancellationToken)
    {
        long totalBytes = 0;
        try
        {
            foreach (var image in images)
            {
                var source = await r2.DownloadAsync(image.Key, MaximumFileBytes + 1, cancellationToken);
                totalBytes += source.LongLength;
                var validationError = ValidatePng(source);
                if (validationError is not null || totalBytes > MaximumRequestFileBytes)
                {
                    await CleanupAsync(authorId, images);
                    return (AuthorOperationStatus.Invalid, validationError ?? "The images together may be at most 25 MB.");
                }
            }
            return null;
        }
        catch (InvalidDataException)
        {
            await CleanupAsync(authorId, images);
            return (AuthorOperationStatus.Invalid, "Each image may be at most 10 MB.");
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning("R2 uploaded-image verification failed for {AuthorId}: {ErrorType}", authorId, error.GetType().Name);
            await CleanupAsync(authorId, images);
            return (AuthorOperationStatus.ProviderUnavailable,
                "The uploaded images could not be verified. Prepare fresh uploads and try again.");
        }
        catch
        {
            await CleanupAsync(authorId, images);
            throw;
        }
    }

    private static string? ValidatePng(byte[] source)
    {
        if (source.LongLength is < 1 or > MaximumFileBytes) return "Each image may be at most 10 MB.";
        try
        {
            using var data = SKData.CreateCopy(source);
            using var codec = SKCodec.Create(data);
            if (codec is null || codec.EncodedFormat != SKEncodedImageFormat.Png)
            {
                return "Every image must contain a valid PNG file.";
            }
            var width = codec.Info.Width;
            var height = codec.Info.Height;
            if (width < MinimumDimension || height < MinimumDimension ||
                width > MaximumDimension || height > MaximumDimension || (long)width * height > MaximumPixels)
            {
                return $"PNG dimensions must be {MinimumDimension}–{MaximumDimension}px with at most {MaximumPixels:N0} pixels.";
            }
            using var bitmap = SKBitmap.Decode(source);
            return bitmap is null ? "Every image must decode as a valid PNG file." : null;
        }
        catch
        {
            return "Every image must decode as a valid PNG file.";
        }
    }

    private async Task<bool> CleanupIfUnreferencedLockedAsync(Guid authorId, IReadOnlyCollection<AuthorImage> images)
    {
        try
        {
            if (await repository.ReferencesAnyImageAsync(authorId, images.Select(image => image.Key).ToArray(), CancellationToken.None)) return false;
        }
        catch (Exception error)
        {
            logger.LogWarning("Skipped uncertain R2 cleanup for {AuthorId}: {ErrorType}", authorId, error.GetType().Name);
            return false;
        }
        return await CleanupAsync(authorId, images);
    }

    private async Task<bool> CleanupAsync(Guid authorId, IReadOnlyCollection<AuthorImage> images)
    {
        var removed = true;
        foreach (var image in images.Where(image => IsOwnedKey(authorId, image.Key)))
        {
            try
            {
                await r2.DeleteAsync(image.Key, CancellationToken.None);
            }
            catch (Exception error)
            {
                removed = false;
                logger.LogWarning("R2 cleanup failed for {AuthorId}: {ErrorType}", authorId, error.GetType().Name);
            }
        }
        return removed;
    }

    private string CreateBinding(Guid authorId, int count)
    {
        var expires = timeProvider.GetUtcNow().AddMinutes(15).ToUnixTimeSeconds();
        var payload = Base64UrlEncoder.Encode(Encoding.UTF8.GetBytes($"{authorId:N}.{count}.{expires}"));
        var signature = HMACSHA256.HashData(tokenSettings.SigningKey, Encoding.ASCII.GetBytes(payload));
        return $"{payload}.{Base64UrlEncoder.Encode(signature)}";
    }

    private bool ValidBinding(string binding, Guid authorId, int count, bool allowExpired = false)
    {
        if (string.IsNullOrEmpty(binding)) return false;
        var parts = binding.Split('.');
        if (parts.Length != 2) return false;
        byte[] supplied;
        try { supplied = Base64UrlEncoder.DecodeBytes(parts[1]); }
        catch { return false; }
        var expected = HMACSHA256.HashData(tokenSettings.SigningKey, Encoding.ASCII.GetBytes(parts[0]));
        if (!CryptographicOperations.FixedTimeEquals(supplied, expected)) return false;
        try
        {
            var payload = Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(parts[0])).Split('.');
            return payload.Length == 3 && payload[0] == authorId.ToString("N") &&
                int.TryParse(payload[1], out var boundCount) && boundCount == count &&
                long.TryParse(payload[2], out var expires) &&
                (allowExpired || timeProvider.GetUtcNow().ToUnixTimeSeconds() <= expires);
        }
        catch { return false; }
    }

    private static bool IsAllocatedSequence(IReadOnlyList<long> numbers) =>
        numbers.Count is >= 1 and <= MaximumFilesPerRequest &&
        numbers.Order().SequenceEqual(Enumerable.Range(1, numbers.Count).Select(value => (long)value));

    private Author PreparedAuthor(Guid id, string[] names, IReadOnlyList<long> numbers) => new()
    {
        Id = id,
        Name = names,
        LastImageNumber = numbers.Count,
        Images = numbers.Order().Select(number => Image(id, number)).ToList(),
    };

    private static bool Matches(Author existing, Author requested) =>
        existing.LastImageNumber == requested.LastImageNumber &&
        existing.Name.SequenceEqual(requested.Name) &&
        existing.Images.SequenceEqual(requested.Images);

    private static AuthorDetailResponse Detail(Author author) => new(
        author.Id,
        author.Name,
        author.Images.Select(image => new AuthorImageResponse(Number(author.Id, image.Key), image.Url)).ToArray());

    private static string Key(Guid id, long number) => $"{id:D}/{number}.png";

    private AuthorImage Image(Guid id, long number)
    {
        var key = Key(id, number);
        return new AuthorImage(key, r2Settings.PublicUrl(key));
    }

    private static long Number(Guid id, string key) =>
        IsOwnedKey(id, key) && long.TryParse(key[(key.IndexOf('/') + 1)..^4], out var number) ? number : 0;

    private static bool IsOwnedKey(Guid id, string key) =>
        key.StartsWith($"{id:D}/", StringComparison.Ordinal) && key.EndsWith(".png", StringComparison.Ordinal) &&
        long.TryParse(key[(key.IndexOf('/') + 1)..^4], out var number) && number > 0;
}
