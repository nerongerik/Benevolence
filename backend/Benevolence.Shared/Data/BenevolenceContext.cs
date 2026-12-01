using System.Text.Json;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Benevolence.Shared.Data;

public sealed class BenevolenceContext(DbContextOptions<BenevolenceContext> options) : DbContext(options)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string FurtherReadingCheck = """
        jsonb_typeof("FurtherReading") = 'array'
        AND jsonb_array_length("FurtherReading") = jsonb_array_length(jsonb_path_query_array(
            "FurtherReading",
            '$[*] ? (
                @.type() == "object"
                && (!(exists (@.english)) || @.english.type() == "string" || @.english.type() == "null")
                && (!(exists (@.serbian)) || @.serbian.type() == "string" || @.serbian.type() == "null")
                && (
                    (@.english.type() == "string" && @.english like_regex "\\S")
                    || (@.serbian.type() == "string" && @.serbian like_regex "\\S")
                )
            )'
        ))
        """;

    public DbSet<Editor> Editors => Set<Editor>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<Consumer> Consumers => Set<Consumer>();
    public DbSet<Author> Authors => Set<Author>();
    public DbSet<Wisdom> Wisdoms => Set<Wisdom>();
    public DbSet<Submission> Submissions => Set<Submission>();
    public DbSet<Inbox> Inbox => Set<Inbox>();
    public DbSet<ReligiousRecent> ReligiousRecents => Set<ReligiousRecent>();
    public DbSet<UniversalRecent> UniversalRecents => Set<UniversalRecent>();
    public DbSet<EverydayRecent> EverydayRecents => Set<EverydayRecent>();
    public DbSet<Today> Today => Set<Today>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasPostgresExtension("citext");

        ConfigureEditor(modelBuilder);
        ConfigureRefreshToken(modelBuilder);
        ConfigureConsumer(modelBuilder);
        ConfigureAuthor(modelBuilder);
        ConfigureWisdom(modelBuilder);
        ConfigureSubmission(modelBuilder);
        ConfigureInbox(modelBuilder);
        ConfigureRecents(modelBuilder);
        ConfigureToday(modelBuilder);
    }

    private static void ConfigureEditor(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Editor>(entity =>
        {
            entity.ToTable("Editors", table =>
            {
                table.HasCheckConstraint("CK_Editors_Language", "\"Language\" IN (0, 1)");
                table.HasCheckConstraint("CK_Editors_Username", "btrim(\"Username\"::text) <> ''");
                table.HasCheckConstraint("CK_Editors_Email", "btrim(\"Email\"::text) <> ''");
                table.HasCheckConstraint("CK_Editors_PasswordHash", "btrim(\"PasswordHash\") <> ''");
            });
            entity.HasKey(editor => editor.Id);
            entity.Property(editor => editor.Id).ValueGeneratedNever();
            entity.Property(editor => editor.Username).HasColumnType("citext").HasMaxLength(100);
            entity.Property(editor => editor.Email).HasColumnType("citext").HasMaxLength(320);
            entity.Property(editor => editor.PasswordHash).HasMaxLength(1000);
            entity.Property(editor => editor.Language).HasConversion<short>().HasColumnType("smallint");
            entity.HasIndex(editor => editor.Username).IsUnique();
            entity.HasIndex(editor => editor.Email).IsUnique();
        });
    }

    private static void ConfigureRefreshToken(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<RefreshToken>(entity =>
        {
            entity.ToTable("RefreshTokens", table =>
            {
                table.HasCheckConstraint("CK_RefreshTokens_Digest", "\"TokenDigest\" ~ '^[0-9a-f]{64}$'");
                table.HasCheckConstraint("CK_RefreshTokens_Expiry", "\"ExpiresAtUtc\" > \"CreatedAtUtc\"");
            });
            entity.HasKey(token => token.Id);
            entity.Property(token => token.Id).ValueGeneratedNever();
            entity.Property(token => token.TokenDigest).HasColumnType("character(64)");
            entity.Property(token => token.CreatedAtUtc).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(token => token.ExpiresAtUtc).HasColumnType("timestamp with time zone");
            entity.Property(token => token.ConsumedAtUtc).HasColumnType("timestamp with time zone");
            entity.Property(token => token.RevokedAtUtc).HasColumnType("timestamp with time zone");
            entity.HasIndex(token => token.TokenDigest).IsUnique();
            entity.HasIndex(token => new { token.EditorId, token.ExpiresAtUtc });
            entity.HasIndex(token => token.FamilyId);
            entity.HasIndex(token => token.ReplacedByTokenId)
                .IsUnique()
                .HasFilter("\"ReplacedByTokenId\" IS NOT NULL");
            entity.HasOne(token => token.Editor)
                .WithMany(editor => editor.RefreshTokens)
                .HasForeignKey(token => token.EditorId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(token => token.ReplacedByToken)
                .WithOne()
                .HasForeignKey<RefreshToken>(token => token.ReplacedByTokenId)
                .OnDelete(DeleteBehavior.SetNull);
        });
    }

    private static void ConfigureConsumer(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Consumer>(entity =>
        {
            entity.ToTable("Consumers", table =>
            {
                table.HasCheckConstraint("CK_Consumers_Language", "\"Language\" IN (0, 1)");
                table.HasCheckConstraint("CK_Consumers_WisdomPreference", "\"WisdomPreference\" IN ('religious', 'everyday', 'universal')");
                table.HasCheckConstraint("CK_Consumers_ReminderMinutes", "\"ReminderMinutes\" BETWEEN 0 AND 1410 AND \"ReminderMinutes\" % 30 = 0");
                table.HasCheckConstraint("CK_Consumers_TimeZone", "btrim(\"TimeZoneId\") <> ''");
                table.HasCheckConstraint("CK_Consumers_FailureCount", "\"DeliveryFailureCount\" >= 0");
                table.HasCheckConstraint("CK_Consumers_MutationVersion", "\"MutationVersion\" >= 0");
                table.HasCheckConstraint("CK_Consumers_ActiveToken", "\"IsActive\" = (\"FcmToken\" IS NOT NULL) AND (\"FcmToken\" IS NULL OR btrim(\"FcmToken\") <> '')");
            });
            entity.HasKey(consumer => consumer.Id);
            entity.Property(consumer => consumer.Id).ValueGeneratedNever();
            entity.Property(consumer => consumer.FcmToken).HasMaxLength(4096);
            entity.Property(consumer => consumer.Language).HasConversion<short>().HasColumnType("smallint");
            entity.Property(consumer => consumer.WisdomPreference).HasMaxLength(20).HasDefaultValue(WisdomValues.UniversalCategory);
            entity.Property(consumer => consumer.ReminderMinutes).HasColumnType("smallint");
            entity.Property(consumer => consumer.TimeZoneId).HasMaxLength(255);
            entity.Property(consumer => consumer.IsActive).HasDefaultValue(false);
            entity.Property(consumer => consumer.LastSeenAtUtc).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(consumer => consumer.DeliveryFailureCount).HasDefaultValue(0);
            entity.Property(consumer => consumer.MutationVersion).HasDefaultValue(0L);
            entity.HasIndex(consumer => consumer.FcmToken)
                .IsUnique()
                .HasFilter("\"FcmToken\" IS NOT NULL");
            entity.HasIndex(consumer => new { consumer.IsActive, consumer.ReminderMinutes });
        });
    }

    private static void ConfigureAuthor(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Author>(entity =>
        {
            entity.ToTable("Authors", table =>
            {
                table.HasCheckConstraint("CK_Authors_Name", "COALESCE(array_ndims(\"Name\") = 1, FALSE) AND COALESCE(array_lower(\"Name\", 1) = 1, FALSE) AND COALESCE(array_upper(\"Name\", 1) = 2, FALSE) AND \"Name\"[1] IS NOT NULL AND \"Name\"[2] IS NOT NULL AND btrim(\"Name\"[1]) <> '' AND btrim(\"Name\"[2]) <> ''");
                table.HasCheckConstraint("CK_Authors_Images", "jsonb_typeof(\"Images\") = 'array' AND jsonb_array_length(\"Images\") > 0 AND jsonb_array_length(\"Images\") = jsonb_array_length(jsonb_path_query_array(\"Images\", '$[*] ? (@.key.type() == \"string\" && @.key != \"\" && @.url.type() == \"string\" && @.url != \"\")'))");
                table.HasCheckConstraint("CK_Authors_ImageNumber", "\"LastImageNumber\" >= 1");
            });
            entity.HasKey(author => author.Id);
            entity.Property(author => author.Id).ValueGeneratedNever();
            ConfigureLocalizedArray(entity.Property(author => author.Name));
            ConfigureJson(entity.Property(author => author.Images), AuthorImagesConverter(), AuthorImagesComparer());
            entity.Property(author => author.LastImageNumber).IsConcurrencyToken().HasDefaultValue(0L);
        });
    }

    private static void ConfigureWisdom(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Wisdom>(entity =>
        {
            entity.ToTable("Wisdoms", table =>
            {
                table.HasCheckConstraint("CK_Wisdoms_Quote", "COALESCE(array_ndims(\"Quote\") = 1, FALSE) AND COALESCE(array_lower(\"Quote\", 1) = 1, FALSE) AND COALESCE(array_upper(\"Quote\", 1) = 2, FALSE) AND \"Quote\"[1] IS NOT NULL AND \"Quote\"[2] IS NOT NULL AND btrim(\"Quote\"[1]) <> '' AND btrim(\"Quote\"[2]) <> ''");
                table.HasCheckConstraint("CK_Wisdoms_Elaboration", "\"Elaboration\" IS NULL OR (COALESCE(array_ndims(\"Elaboration\") = 1, FALSE) AND COALESCE(array_lower(\"Elaboration\", 1) = 1, FALSE) AND COALESCE(array_upper(\"Elaboration\", 1) = 2, FALSE) AND \"Elaboration\"[1] IS NOT NULL AND \"Elaboration\"[2] IS NOT NULL AND btrim(\"Elaboration\"[1]) <> '' AND btrim(\"Elaboration\"[2]) <> '')");
                table.HasCheckConstraint("CK_Wisdoms_Category", "\"Category\" IN ('religious', 'everyday', 'universal')");
                table.HasCheckConstraint("CK_Wisdoms_Contributor", "(\"SourceSubmissionId\" IS NULL) = (\"ContributorName\" IS NULL)");
                table.HasCheckConstraint("CK_Wisdoms_ContributorName", "\"ContributorName\" IS NULL OR btrim(\"ContributorName\") <> ''");
                table.HasCheckConstraint("CK_Wisdoms_FurtherReading", FurtherReadingCheck);
            });
            entity.HasKey(wisdom => wisdom.Id);
            entity.Property(wisdom => wisdom.Id).ValueGeneratedNever();
            ConfigureLocalizedArray(entity.Property(wisdom => wisdom.Quote));
            ConfigureLocalizedArray(entity.Property(wisdom => wisdom.Elaboration));
            ConfigureJson(entity.Property(wisdom => wisdom.FurtherReading), FurtherReadingConverter(), FurtherReadingComparer());
            entity.Property(wisdom => wisdom.Category).HasMaxLength(100);
            entity.Property(wisdom => wisdom.ContributorName).HasMaxLength(200);
            entity.HasIndex(wisdom => wisdom.AuthorId);
            entity.HasIndex(wisdom => wisdom.SourceSubmissionId)
                .IsUnique()
                .HasFilter("\"SourceSubmissionId\" IS NOT NULL");
            entity.HasOne(wisdom => wisdom.Author)
                .WithMany(author => author.Wisdoms)
                .HasForeignKey(wisdom => wisdom.AuthorId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

    private static void ConfigureSubmission(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Submission>(entity =>
        {
            entity.ToTable("Submissions", table =>
            {
                table.HasCheckConstraint("CK_Submissions_Language", "\"Language\" IN (0, 1)");
                table.HasCheckConstraint("CK_Submissions_AuthorChoice", "(\"AuthorId\" IS NOT NULL AND \"ProposedAuthorName\" IS NULL) OR (\"AuthorId\" IS NULL AND \"ProposedAuthorName\" IS NOT NULL AND btrim(\"ProposedAuthorName\") <> '')");
                table.HasCheckConstraint("CK_Submissions_SigningName", "btrim(\"SigningName\") <> ''");
                table.HasCheckConstraint("CK_Submissions_Email", "btrim(\"Email\"::text) <> ''");
                table.HasCheckConstraint("CK_Submissions_Quote", "btrim(\"Quote\") <> ''");
                table.HasCheckConstraint("CK_Submissions_Elaboration", "\"Elaboration\" IS NULL OR btrim(\"Elaboration\") <> ''");
            });
            entity.HasKey(submission => submission.Id);
            entity.Property(submission => submission.Id).ValueGeneratedNever();
            entity.Property(submission => submission.SigningName).HasMaxLength(200);
            entity.Property(submission => submission.Email).HasColumnType("citext").HasMaxLength(320);
            entity.Property(submission => submission.SubmittedAtUtc).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(submission => submission.Language).HasConversion<short>().HasColumnType("smallint");
            entity.Property(submission => submission.ProposedAuthorName).HasMaxLength(500);
            entity.HasIndex(submission => submission.SubmittedAtUtc);
            entity.HasIndex(submission => submission.AuthorId);
            entity.HasOne(submission => submission.Author)
                .WithMany(author => author.PendingSubmissions)
                .HasForeignKey(submission => submission.AuthorId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void ConfigureInbox(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Inbox>(entity =>
        {
            entity.ToTable("Inbox");
            entity.HasKey(inbox => inbox.Id);
            entity.Property(inbox => inbox.Id).ValueGeneratedNever();
            entity.Property(inbox => inbox.Date).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(inbox => inbox.Read).HasDefaultValue(false);
            entity.HasIndex(inbox => new { inbox.EditorId, inbox.SubmissionId }).IsUnique();
            entity.HasIndex(inbox => new { inbox.EditorId, inbox.Date, inbox.Id });
            entity.HasIndex(inbox => inbox.SubmissionId);
            entity.HasOne(inbox => inbox.Editor)
                .WithMany(editor => editor.InboxEntries)
                .HasForeignKey(inbox => inbox.EditorId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(inbox => inbox.Submission)
                .WithMany(submission => submission.InboxEntries)
                .HasForeignKey(inbox => inbox.SubmissionId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

    private static void ConfigureRecents(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ReligiousRecent>(entity =>
        {
            entity.ToTable("ReligiousRecents");
            entity.HasKey(recent => recent.WisdomId);
            entity.Property(recent => recent.Date).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(recent => recent.Date);
            entity.HasOne(recent => recent.Wisdom)
                .WithMany(wisdom => wisdom.ReligiousRecents)
                .HasForeignKey(recent => recent.WisdomId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<UniversalRecent>(entity =>
        {
            entity.ToTable("UniversalRecents");
            entity.HasKey(recent => recent.WisdomId);
            entity.Property(recent => recent.Date).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(recent => recent.Date);
            entity.HasOne(recent => recent.Wisdom)
                .WithMany(wisdom => wisdom.UniversalRecents)
                .HasForeignKey(recent => recent.WisdomId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<EverydayRecent>(entity =>
        {
            entity.ToTable("EverydayRecents");
            entity.HasKey(recent => recent.WisdomId);
            entity.Property(recent => recent.Date).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(recent => recent.Date);
            entity.HasOne(recent => recent.Wisdom)
                .WithMany(wisdom => wisdom.EverydayRecents)
                .HasForeignKey(recent => recent.WisdomId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

    private static void ConfigureToday(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Today>(entity =>
        {
            entity.ToTable("Today", table =>
                table.HasCheckConstraint("CK_Today_Type", "\"Type\" IN ('religious', 'universal', 'everyday')"));
            entity.HasKey(today => today.Type);
            entity.Property(today => today.Type).HasMaxLength(20).ValueGeneratedNever();
            entity.Property(today => today.Date).HasColumnType("timestamp with time zone").HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(today => today.WisdomId);
            entity.HasOne(today => today.Wisdom)
                .WithMany(wisdom => wisdom.TodaySelections)
                .HasForeignKey(today => today.WisdomId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void ConfigureLocalizedArray<TProperty>(Microsoft.EntityFrameworkCore.Metadata.Builders.PropertyBuilder<TProperty> property)
    {
        property.HasColumnType("text[]");
        if (typeof(TProperty) == typeof(string[]))
        {
            property.Metadata.SetValueComparer(LocalizedArrayComparer());
        }
    }

    private static void ConfigureJson<T>(
        Microsoft.EntityFrameworkCore.Metadata.Builders.PropertyBuilder<T> property,
        ValueConverter<T, string> converter,
        ValueComparer<T> comparer)
        where T : class
    {
        property.HasConversion(converter).HasColumnType("jsonb");
        property.Metadata.SetValueComparer(comparer);
    }

    private static ValueComparer<string[]> LocalizedArrayComparer() => new(
        (left, right) => left == null ? right == null : right != null && left.SequenceEqual(right),
        value => value == null ? 0 : value.Aggregate(0, (hash, item) => HashCode.Combine(hash, item)),
        value => value == null ? Array.Empty<string>() : value.ToArray());

    private static ValueConverter<List<AuthorImage>, string> AuthorImagesConverter() => new(
        value => JsonSerializer.Serialize(value, JsonOptions),
        value => JsonSerializer.Deserialize<List<AuthorImage>>(value, JsonOptions) ?? new());

    private static ValueComparer<List<AuthorImage>> AuthorImagesComparer() => new(
        (left, right) => left == null ? right == null : right != null && left.SequenceEqual(right),
        value => value == null ? 0 : value.Aggregate(0, (hash, item) => HashCode.Combine(hash, item)),
        value => value == null ? new List<AuthorImage>() : value.ToList());

    private static ValueConverter<List<FurtherReading>, string> FurtherReadingConverter() => new(
        value => JsonSerializer.Serialize(value, JsonOptions),
        value => JsonSerializer.Deserialize<List<FurtherReading>>(value, JsonOptions) ?? new());

    private static ValueComparer<List<FurtherReading>> FurtherReadingComparer() => new(
        (left, right) => left == null ? right == null : right != null && left.SequenceEqual(right),
        value => value == null ? 0 : value.Aggregate(0, (hash, item) => HashCode.Combine(hash, item)),
        value => value == null ? new List<FurtherReading>() : value.ToList());
}
