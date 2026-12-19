using EsitEgitim.Core.Domain.Enums;
using Microsoft.AspNetCore.Identity;

namespace EsitEgitim.Core.Domain.Entities;

/// <summary>Tüm roller için ortak kullanıcı. Rol bilgisi Identity rollerinde tutulur.</summary>
public class AppUser : IdentityUser<Guid>
{
    public string FullName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Moderasyon sonucu sistemden çıkarılan kullanıcı.</summary>
    public bool IsBanned { get; set; }

    public StudentProfile? StudentProfile { get; set; }
    public VolunteerProfile? VolunteerProfile { get; set; }
}

/// <summary>Öğrenci profili. Birincil anahtar = kullanıcı Id (1-1).</summary>
public class StudentProfile
{
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;

    public EducationLevel Level { get; set; }
    /// <summary>1-12 arası sınıf.</summary>
    public int Grade { get; set; }
    public string? City { get; set; }
    /// <summary>İlgi alanları / hedefler (mentorluk asistanı için serbest metin).</summary>
    public string? Interests { get; set; }

    /// <summary>Duyma engelli öğrenci: oturumlarda canlı altyazı otomatik açılır.</summary>
    public bool NeedsCaptions { get; set; }
}

/// <summary>Gönüllü eğitmen / mentor profili. Admin onayından sonra aktif olur.</summary>
public class VolunteerProfile
{
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;

    public string? University { get; set; }
    /// <summary>Okuduğu / mezun olduğu bölüm (zorunlu).</summary>
    public string Department { get; set; } = string.Empty;
    public string? Occupation { get; set; }
    public string? Bio { get; set; }

    public VolunteerApprovalStatus ApprovalStatus { get; set; } = VolunteerApprovalStatus.Pending;
    public DateTime? ReviewedAt { get; set; }
    public Guid? ReviewedById { get; set; }
    public string? ReviewNote { get; set; }

    public PresenceStatus Presence { get; set; } = PresenceStatus.Offline;
    public DateTime? LastSeenAt { get; set; }

    public double RatingAverage { get; set; }
    public int RatingCount { get; set; }

    /// <summary>
    /// İyimser eşzamanlılık belirteci: aynı eğitmenin iki çağrıya birden
    /// Busy olarak atanmasını engeller.
    /// </summary>
    public byte[] RowVersion { get; set; } = [];

    public List<VolunteerExpertise> Expertises { get; set; } = [];
    public List<AvailabilitySlot> AvailabilitySlots { get; set; } = [];
}

/// <summary>Gönüllünün destek verebildiği ders/konu veya mentorluk alanı.</summary>
public class VolunteerExpertise
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid VolunteerId { get; set; }
    public VolunteerProfile Volunteer { get; set; } = null!;

    public ExpertiseKind Kind { get; set; }

    /// <summary>Curriculum için: kademe.</summary>
    public EducationLevel? Level { get; set; }
    /// <summary>Curriculum için: ders adı (örn. "Matematik").</summary>
    public string? Subject { get; set; }
    /// <summary>Curriculum için isteğe bağlı: belirli bir konu.</summary>
    public string? TopicCode { get; set; }
    public CurriculumTopic? Topic { get; set; }

    /// <summary>Mentorship için: alan (örn. "Bilgisayar Mühendisliği").</summary>
    public string? MentorshipField { get; set; }
}

/// <summary>Gönüllünün haftalık müsait olduğu zaman dilimi.</summary>
public class AvailabilitySlot
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid VolunteerId { get; set; }
    public VolunteerProfile Volunteer { get; set; } = null!;

    public DayOfWeek DayOfWeek { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
}
