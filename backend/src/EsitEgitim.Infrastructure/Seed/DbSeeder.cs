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
        // Gönüllüler: onaylı + müsait ders verenler, mentorlar, 1 onay bekleyen
        await EnsureVolunteerAsync("ayse.gonullu@demo.local", "Ayşe Yılmaz", password,
            "Matematik Öğretmenliği", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Curr(EducationLevel.Ortaokul, "Matematik"), Curr(EducationLevel.Lise, "Matematik")],
            "Boğaziçi Üniversitesi", "Matematik öğretmeni",
            "Altı yıldır ortaokul ve lise öğrencilerine matematik anlatıyorum. Kesirler, oran-orantı ve türev en sevdiğim konular; adım adım, görselle anlatırım.");

        await EnsureVolunteerAsync("mehmet.gonullu@demo.local", "Mehmet Demir", password,
            "Fizik", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Curr(EducationLevel.Lise, "Fizik"), Curr(EducationLevel.Ortaokul, "Fen Bilimleri")],
            "ODTÜ", "Fizik yüksek lisans öğrencisi",
            "Fiziği günlük hayattan örneklerle anlatmayı seviyorum. Newton yasaları, elektrik ve optikte YKS'ye hazırlanan öğrencilere destek oluyorum.");

        await EnsureVolunteerAsync("zeynep.mentor@demo.local", "Zeynep Kaya", password,
            "Bilgisayar Mühendisliği", VolunteerApprovalStatus.Approved, PresenceStatus.Offline,
            [Mentor("Bilgisayar Mühendisliği"), Curr(EducationLevel.Lise, "Matematik")],
            "İTÜ", "Yazılım mühendisi",
            "Küçük bir ilçeden çıkıp bilgisayar mühendisi oldum. Bölüm seçimi, YKS stratejisi ve yazılım kariyeri hakkında konuşmaktan mutluluk duyarım.");

        await EnsureVolunteerAsync("burak.mentor@demo.local", "Burak Aydın", password,
            "Tıp", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Mentor("Tıp"), Curr(EducationLevel.Lise, "Biyoloji")],
            "Hacettepe Üniversitesi", "Asistan doktor",
            "Tıp fakültesi sürecini, hastane hayatını ve biyolojiyi anlatırım. Sağlık alanını düşünen öğrencilere yol gösteriyorum.");

        await EnsureVolunteerAsync("selin.gonullu@demo.local", "Selin Çelik", password,
            "Sınıf Öğretmenliği", VolunteerApprovalStatus.Approved, PresenceStatus.Available,
            [Curr(EducationLevel.Ilkokul, "Matematik"), Curr(EducationLevel.Ilkokul, "Türkçe"), Curr(EducationLevel.Ortaokul, "Türkçe")],
            "Ankara Üniversitesi", "Sınıf öğretmeni",
            "İlkokul öğrencileriyle okuma-yazma, dört işlem ve problem çözme üzerine çalışıyorum. Sabırlı ve oyunlaştırarak anlatırım.");

        await EnsureVolunteerAsync("can.bekleyen@demo.local", "Can Öztürk", password,
            "Kimya", VolunteerApprovalStatus.Pending, PresenceStatus.Offline,
            [Curr(EducationLevel.Lise, "Kimya")],
            "Ege Üniversitesi", "Kimya öğrencisi", "Lise kimyasında mol kavramı ve tepkimeler konusunda yardım etmek istiyorum.");

        // Öğrenciler
        await EnsureStudentAsync("elif.ogrenci@demo.local", "Elif Şahin", password,
            EducationLevel.Ortaokul, 7, needsCaptions: true, city: "Van");
        await EnsureStudentAsync("emre.ogrenci@demo.local", "Emre Arslan", password,
            EducationLevel.Lise, 12, needsCaptions: false, interests: "Bilgisayar, yazılım, robotik", city: "Şanlıurfa");
        await EnsureStudentAsync("mert.ogrenci@demo.local", "Mert Koç", password,
            EducationLevel.Ilkokul, 4, needsCaptions: false, city: "Hakkari");

        await EnsureUserAsync("bagisci@demo.local", "Deniz Bağışçı", password, Roles.Donor);
        await db.SaveChangesAsync(ct);

        await SeedDemoActivityAsync(ct);
    }

    /// <summary>
    /// Demo ekranları boş görünmesin diye: geçmiş oturumlar + puanlar, yaklaşan açık dersler,
    /// ihtiyaç ilanları ve bekleyen bir mentorluk isteği. Her parça yalnızca yoksa eklenir.
    /// </summary>
    private async Task SeedDemoActivityAsync(CancellationToken ct)
    {
        var id = await db.Users.Where(u => u.Email!.EndsWith("@demo.local"))
            .ToDictionaryAsync(u => u.Email!.Split('@')[0], u => u.Id, ct);
        Guid U(string key) => id[key];
        var now = DateTime.UtcNow;
        // Türkiye saatiyle (UTC+3) bugünden 'days' gün sonra saat 'hour'
        DateTime TrAt(int days, int hour) => now.Date.AddDays(days).AddHours(hour - 3);

        // 1) Geçmiş oturumlar ve puanlar (gönüllü profillerinde yorum ve ortalama görünsün)
        if (!await db.Ratings.AnyAsync(ct))
        {
            var history = new (string Volunteer, string Student, string? Topic, string Title, int Days, int StudentScore, string Comment, int VolunteerScore)[]
            {
                ("ayse.gonullu", "elif.ogrenci", "O7-MAT-03", "Rasyonel sayılarla toplama", 6, 5, "Paydaları eşitlemeyi sonunda anladım, çok sabırlıydı.", 5),
                ("ayse.gonullu", "emre.ogrenci", "L12-MAT-03", "Türev ve teğet eğimi", 4, 5, "Türevi grafikle anlatması çok iyiydi.", 5),
                ("ayse.gonullu", "elif.ogrenci", "O7-MAT-05", "Oran-orantı problemi", 2, 4, "Güzel anlattı, biraz hızlıydı.", 5),
                ("mehmet.gonullu", "emre.ogrenci", "L11-FIZ-01", "Newton'un 2. yasası", 5, 5, "F=ma'yı örneklerle anlattı, teşekkürler.", 4),
                ("mehmet.gonullu", "elif.ogrenci", null, "Fen: maddenin halleri", 3, 4, "Altyazı sayesinde rahat takip ettim.", 5),
            };
            var topics = await db.CurriculumTopics.Select(t => t.Code).ToHashSetAsync(ct);
            foreach (var h in history)
            {
                var start = TrAt(-h.Days, 20);
                var session = new Session
                {
                    Type = SessionType.Instant, Status = SessionStatus.Completed,
                    VolunteerId = U(h.Volunteer), Title = h.Title,
                    TopicCode = h.Topic is not null && topics.Contains(h.Topic) ? h.Topic : null,
                    StartsAt = start, EndsAt = start.AddMinutes(25), Capacity = 1, CreatedAt = start,
                    MeetingUrl = null
                };
                session.Participants.Add(new SessionParticipant { SessionId = session.Id, StudentId = U(h.Student), JoinedAt = start });
                db.Sessions.Add(session);
                db.Ratings.Add(new Rating { SessionId = session.Id, RaterId = U(h.Student), RateeId = U(h.Volunteer), Score = h.StudentScore, Comment = h.Comment, CreatedAt = start.AddMinutes(30) });
                db.Ratings.Add(new Rating { SessionId = session.Id, RaterId = U(h.Volunteer), RateeId = U(h.Student), Score = h.VolunteerScore, CreatedAt = start.AddMinutes(31) });
            }
            await db.SaveChangesAsync(ct);

            foreach (var v in history.Select(h => h.Volunteer).Distinct())
            {
                var scores = history.Where(h => h.Volunteer == v).Select(h => h.StudentScore).ToList();
                var volunteerId = U(v);
                var profile = await db.VolunteerProfiles.FirstAsync(p => p.UserId == volunteerId, ct);
                profile.RatingAverage = Math.Round(scores.Average(), 2);
                profile.RatingCount = scores.Count;
            }
            await db.SaveChangesAsync(ct);
        }

        // 2) Yaklaşan açık dersler (her açılışta: demo gönüllülerinin yaklaşan dersi yoksa)
        var demoVolunteers = new[] { U("ayse.gonullu"), U("mehmet.gonullu"), U("selin.gonullu") };
        if (!await db.Sessions.AnyAsync(s => s.Type == SessionType.OpenLesson && s.Status == SessionStatus.Scheduled
                && s.StartsAt > now && demoVolunteers.Contains(s.VolunteerId), ct))
        {
            var lessons = new (string Volunteer, string Topic, string Title, string Description, int Days, int Hour, int Capacity)[]
            {
                ("ayse.gonullu", "O7-MAT-06", "Yüzde problemleri: indirim ve zam", "LGS tarzı yüzde sorularını birlikte çözeceğiz. Kâğıt-kalem hazır olsun.", 1, 19, 20),
                ("mehmet.gonullu", "L11-FIZ-01", "YKS Fizik: Newton'un hareket yasaları", "Kuvvet-ivme ilişkisi, sürtünme ve çıkmış sorular.", 2, 20, 30),
                ("selin.gonullu", "I4-MAT-02", "4. sınıf: kesirlere giriş", "Pizza dilimleriyle kesirleri öğreniyoruz.", 3, 17, 15),
            };
            foreach (var l in lessons)
            {
                var topic = l.Topic;
                if (!await db.CurriculumTopics.AnyAsync(t => t.Code == topic, ct)) continue;
                var start = TrAt(l.Days, l.Hour);
                var lesson = new Session
                {
                    Type = SessionType.OpenLesson, Status = SessionStatus.Scheduled, VolunteerId = U(l.Volunteer),
                    Title = l.Title, Description = l.Description, TopicCode = topic,
                    StartsAt = start, EndsAt = start.AddMinutes(60), Capacity = l.Capacity
                };
                lesson.MeetingUrl = $"https://meet.jit.si/EsitEgitim-{lesson.Id:N}";
                db.Sessions.Add(lesson);
            }
            await db.SaveChangesAsync(ct);
        }

        // 3) İhtiyaç ilanları + bir taahhüt
        if (!await db.DonationNeeds.AnyAsync(ct))
        {
            var books = new DonationNeed { StudentId = U("elif.ogrenci"), Title = "LGS hazırlık kitap seti", Category = NeedCategory.Book, Quantity = 1,
                Description = "Matematik ve fen soru bankası. Okulumuzun kütüphanesinde yok.", CreatedAt = now.AddDays(-3) };
            var tests = new DonationNeed { StudentId = U("emre.ogrenci"), Title = "YKS deneme sınavı kitapçıkları", Category = NeedCategory.Book, Quantity = 3,
                Description = "TYT-AYT deneme setleri, sınava kadar haftada bir deneme çözmek istiyorum.", CreatedAt = now.AddDays(-2), Status = DonationNeedStatus.PartiallyMet };
            tests.Pledges.Add(new DonationPledge { DonorId = U("bagisci"), Quantity = 1, Note = "Bir seti kargoyla okula gönderebilirim.", CreatedAt = now.AddDays(-1) });
            var tablet = new DonationNeed { StudentId = U("mert.ogrenci"), Title = "Derslere bağlanmak için tablet", Category = NeedCategory.Device, Quantity = 1,
                Description = "Evde ortak tek telefon var; canlı derslere katılmak için tablet lazım.", CreatedAt = now.AddDays(-1) };
            var stationery = new DonationNeed { StudentId = U("mert.ogrenci"), Title = "Kırtasiye seti (defter, kalem, boya)", Category = NeedCategory.Stationery, Quantity = 1, CreatedAt = now.AddHours(-10) };
            db.DonationNeeds.AddRange(books, tests, tablet, stationery);
            await db.SaveChangesAsync(ct);
        }

        // 4) Bekleyen mentorluk isteği (Emre → Zeynep)
        if (!await db.PrivateRequests.AnyAsync(ct))
        {
            var start = TrAt(2, 21);
            var pr = new PrivateRequest
            {
                StudentId = U("emre.ogrenci"), VolunteerId = U("zeynep.mentor"), Kind = ExpertiseKind.Mentorship,
                Message = "Bilgisayar mühendisliği ile yazılım mühendisliği arasında kaldım. Tercih döneminden önce sizinle konuşmak isterim.",
                Status = PrivateRequestStatus.AwaitingVolunteer, CreatedAt = now.AddHours(-5), UpdatedAt = now.AddHours(-5)
            };
            pr.Proposals.Add(new PrivateRequestProposal { ProposedBy = ProposalParty.Student, StartsAt = start, EndsAt = start.AddMinutes(30),
                Note = "Akşam saatleri bana uygun.", CreatedAt = now.AddHours(-5) });
            db.PrivateRequests.Add(pr);
            await db.SaveChangesAsync(ct);
        }
    }

    private static VolunteerExpertise Curr(EducationLevel level, string subject) =>
        new() { Kind = ExpertiseKind.Curriculum, Level = level, Subject = subject };

    private static VolunteerExpertise Mentor(string field) =>
        new() { Kind = ExpertiseKind.Mentorship, MentorshipField = field };

    private async Task EnsureVolunteerAsync(string email, string name, string password, string department,
        VolunteerApprovalStatus status, PresenceStatus presence, List<VolunteerExpertise> expertises,
        string? university = null, string? occupation = null, string? bio = null)
    {
        var user = await EnsureUserAsync(email, name, password, Roles.Volunteer);
        var existing = await db.VolunteerProfiles.FirstOrDefaultAsync(v => v.UserId == user.Id);
        if (existing is not null)
        {
            // Eski demo veritabanlarında boş kalan tanıtım alanlarını doldur
            existing.University ??= university;
            existing.Occupation ??= occupation;
            existing.Bio ??= bio;
            return;
        }

        var slots = new[] { DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Saturday }
            .Select(d => new AvailabilitySlot { DayOfWeek = d, StartTime = new TimeOnly(19, 0), EndTime = new TimeOnly(22, 0) })
            .ToList();

        db.VolunteerProfiles.Add(new VolunteerProfile
        {
            UserId = user.Id,
            Department = department,
            University = university,
            Occupation = occupation,
            Bio = bio,
            ApprovalStatus = status,
            ReviewedAt = status == VolunteerApprovalStatus.Approved ? DateTime.UtcNow : null,
            Presence = presence,
            Expertises = expertises,
            AvailabilitySlots = slots
        });
    }

    private async Task EnsureStudentAsync(string email, string name, string password,
        EducationLevel level, int grade, bool needsCaptions, string? interests = null, string? city = null)
    {
        var user = await EnsureUserAsync(email, name, password, Roles.Student);
        var existing = await db.StudentProfiles.FirstOrDefaultAsync(s => s.UserId == user.Id);
        if (existing is not null)
        {
            existing.City ??= city;
            return;
        }

        db.StudentProfiles.Add(new StudentProfile
        {
            UserId = user.Id, Level = level, Grade = grade,
            NeedsCaptions = needsCaptions, Interests = interests, City = city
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
