using System.Text.Json;
using System.Text.Json.Serialization;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace EsitEgitim.Infrastructure.Seed;

public class SeedOptions
{
    public const string Section = "Seed";

    /// <summary>shared/curriculum.json yolu (uygulama klasörüne göre).</summary>
    public string CurriculumPath { get; set; } = "SeedData/curriculum.json";

    public string? AdminEmail { get; set; }
    public string? AdminPassword { get; set; }

    /// <summary>Yalnızca geliştirme: ön/yapay zeka ekibi için örnek kullanıcılar.</summary>
    public bool DemoData { get; set; }
    public string? DemoPassword { get; set; }
}

public class DbSeeder(
    AppDbContext db,
    UserManager<AppUser> users,
    RoleManager<IdentityRole<Guid>> roles,
    IOptions<SeedOptions> options,
    ILogger<DbSeeder> logger)
{
    private readonly SeedOptions _opt = options.Value;

    public async Task SeedAsync(CancellationToken ct = default)
    {
        await db.Database.MigrateAsync(ct);
        await SeedRolesAsync();
        await SeedCurriculumAsync(ct);

        if (!string.IsNullOrWhiteSpace(_opt.AdminEmail) && !string.IsNullOrWhiteSpace(_opt.AdminPassword))
            await EnsureUserAsync(_opt.AdminEmail, "Sistem Yöneticisi", _opt.AdminPassword, Roles.Admin);

        if (_opt.DemoData && !string.IsNullOrWhiteSpace(_opt.DemoPassword))
            await SeedDemoDataAsync(_opt.DemoPassword, ct);
    }

    private async Task SeedRolesAsync()
    {
        foreach (var role in Roles.All)
            if (!await roles.RoleExistsAsync(role))
                await roles.CreateAsync(new IdentityRole<Guid>(role));
    }

    private async Task SeedCurriculumAsync(CancellationToken ct)
    {
        var path = Path.Combine(AppContext.BaseDirectory, _opt.CurriculumPath);
        if (!File.Exists(path))
        {
            logger.LogWarning("Müfredat dosyası bulunamadı: {Path}", path);
            return;
        }

        await using var stream = File.OpenRead(path);
        var file = await JsonSerializer.DeserializeAsync<CurriculumFile>(stream, JsonOpts, ct);
        if (file is null) return;

        var existing = await db.CurriculumTopics.Select(t => t.Code).ToHashSetAsync(ct);
        var added = 0;
        foreach (var t in file.Topics.Where(t => !existing.Contains(t.Code)))
        {
            db.CurriculumTopics.Add(new CurriculumTopic
            {
                Code = t.Code, Level = t.Level, Grade = t.Grade,
                Subject = t.Subject, Unit = t.Unit, Topic = t.Topic
            });
            added++;
        }
        await db.SaveChangesAsync(ct);
        if (added > 0) logger.LogInformation("{Count} müfredat konusu eklendi.", added);
    }

    private async Task SeedDemoDataAsync(string password, CancellationToken ct)
    {
        // Gönüllüler: 2 onaylı + müsait, 1 onaylı mentor, 1 onay bekleyen
        await EnsureVolunteerAsync("ayse.gonullu@demo.local", "Ayşe Yılmaz", password,
            "Matematik Öğretmenliği", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Curr(EducationLevel.Ortaokul, "Matematik"), Curr(EducationLevel.Lise, "Matematik")]);

        await EnsureVolunteerAsync("mehmet.gonullu@demo.local", "Mehmet Demir", password,
            "Fizik", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Curr(EducationLevel.Lise, "Fizik"), Curr(EducationLevel.Ortaokul, "Fen Bilimleri")]);

        await EnsureVolunteerAsync("zeynep.mentor@demo.local", "Zeynep Kaya", password,
            "Bilgisayar Mühendisliği", VolunteerApprovalStatus.Approved, PresenceStatus.Offline,
            [Mentor("Bilgisayar Mühendisliği"), Curr(EducationLevel.Lise, "Matematik")]);

        await EnsureVolunteerAsync("can.bekleyen@demo.local", "Can Öztürk", password,
            "Kimya", VolunteerApprovalStatus.Pending, PresenceStatus.Offline,
            [Curr(EducationLevel.Lise, "Kimya")]);

        // Öğrenciler
        await EnsureStudentAsync("elif.ogrenci@demo.local", "Elif Şahin", password,
            EducationLevel.Ortaokul, 7, needsCaptions: true);
        await EnsureStudentAsync("emre.ogrenci@demo.local", "Emre Arslan", password,
            EducationLevel.Lise, 12, needsCaptions: false, interests: "Bilgisayar, yazılım, robotik");

        await EnsureUserAsync("bagisci@demo.local", "Deniz Bağışçı", password, Roles.Donor);

        await db.SaveChangesAsync(ct);
    }

    private static VolunteerExpertise Curr(EducationLevel level, string subject) =>
        new() { Kind = ExpertiseKind.Curriculum, Level = level, Subject = subject };

    private static VolunteerExpertise Mentor(string field) =>
        new() { Kind = ExpertiseKind.Mentorship, MentorshipField = field };

    private async Task EnsureVolunteerAsync(string email, string name, string password, string department,
        VolunteerApprovalStatus status, PresenceStatus presence, List<VolunteerExpertise> expertises)
    {
        var user = await EnsureUserAsync(email, name, password, Roles.Volunteer);
        if (await db.VolunteerProfiles.AnyAsync(v => v.UserId == user.Id)) return;

        var slots = new[] { DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Saturday }
            .Select(d => new AvailabilitySlot { DayOfWeek = d, StartTime = new TimeOnly(19, 0), EndTime = new TimeOnly(22, 0) })
            .ToList();

        db.VolunteerProfiles.Add(new VolunteerProfile
        {
            UserId = user.Id,
            Department = department,
            ApprovalStatus = status,
            ReviewedAt = status == VolunteerApprovalStatus.Approved ? DateTime.UtcNow : null,
            Presence = presence,
            Expertises = expertises,
            AvailabilitySlots = slots
        });
    }

    private async Task EnsureStudentAsync(string email, string name, string password,
        EducationLevel level, int grade, bool needsCaptions, string? interests = null)
    {
        var user = await EnsureUserAsync(email, name, password, Roles.Student);
        if (await db.StudentProfiles.AnyAsync(s => s.UserId == user.Id)) return;

        db.StudentProfiles.Add(new StudentProfile
        {
            UserId = user.Id, Level = level, Grade = grade,
            NeedsCaptions = needsCaptions, Interests = interests
        });
    }

    private async Task<AppUser> EnsureUserAsync(string email, string fullName, string password, string role)
    {
        var user = await users.FindByEmailAsync(email);
        if (user is null)
        {
            user = new AppUser { UserName = email, Email = email, FullName = fullName, EmailConfirmed = true };
            var result = await users.CreateAsync(user, password);
            if (!result.Succeeded)
                throw new InvalidOperationException(
                    $"Seed kullanıcısı oluşturulamadı ({email}): " +
                    string.Join(", ", result.Errors.Select(e => e.Description)));
        }

        if (!await users.IsInRoleAsync(user, role))
            await users.AddToRoleAsync(user, role);
        return user;
    }

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() }
    };

    private sealed record CurriculumFile(int Version, List<CurriculumItem> Topics);
    private sealed record CurriculumItem(string Code, EducationLevel Level, int Grade, string Subject, string Unit, string Topic);
}
