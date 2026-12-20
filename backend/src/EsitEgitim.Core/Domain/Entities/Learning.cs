using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Domain.Entities;

/// <summary>Anlık soru çözümü talebi (çağrı/kuyruk sistemi).</summary>
public class QuestionRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StudentId { get; set; }
    public AppUser Student { get; set; } = null!;

    public string Text { get; set; } = string.Empty;
    /// <summary>Soruya fotoğraf eklendi mi (fotoğrafın kendisi QuestionImage tablosunda).</summary>
    public bool HasImage { get; set; }
    /// <summary>
    /// Ders ipucu (ör. "Fizik"): yapay zekanın sorudan/fotoğraftan belirlediği ders. Müfredatta uygun
    /// konu bulunamazsa eşleştirme bu derse göre yapılır; konu bulunursa konunun dersi esas alınır.
    /// </summary>
    public string? SubjectHint { get; set; }

    // Yapay zeka analiz sonucu
    public string? TopicCode { get; set; }
    public CurriculumTopic? Topic { get; set; }
    /// <summary>1 (kolay) - 5 (zor).</summary>
    public int? Difficulty { get; set; }
    public double? AnalysisConfidence { get; set; }

    public QuestionStatus Status { get; set; } = QuestionStatus.Created;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ClosedAt { get; set; }

    public Guid? SessionId { get; set; }
    public Session? Session { get; set; }

    /// <summary>Eşleşme skoruna göre sıralı teklif listesi.</summary>
    public List<QuestionOffer> Offers { get; set; } = [];
}

/// <summary>
/// Soru fotoğrafı. Soru sorgularında baytlar yüklenmesin diye ayrı tabloda; yalnızca öğrenci,
/// çağrı alan eğitmen ve admin görebilir.
/// </summary>
public class QuestionImage
{
    public Guid QuestionRequestId { get; set; }
    public QuestionRequest QuestionRequest { get; set; } = null!;
    public byte[] Data { get; set; } = [];
    /// <summary>"image/jpeg", "image/png" veya "image/webp".</summary>
    public string ContentType { get; set; } = string.Empty;
}

/// <summary>Bir anlık soru talebinin sıradaki eğitmene teklif edilmesi.</summary>
public class QuestionOffer
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid QuestionRequestId { get; set; }
    public QuestionRequest QuestionRequest { get; set; } = null!;

    public Guid VolunteerId { get; set; }
    public AppUser Volunteer { get; set; } = null!;

    /// <summary>1 = en yüksek skor.</summary>
    public int Rank { get; set; }
    public double Score { get; set; }

    public OfferStatus Status { get; set; } = OfferStatus.Pending;
    public DateTime? OfferedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public DateTime? RespondedAt { get; set; }
}

/// <summary>
/// Gerçekleşen / planlanan her ders oturumu: anlık soru çözümü, birebir
/// rezervasyonlu ders veya toplu açık ders.
/// </summary>
public class Session
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public SessionType Type { get; set; }
    public SessionStatus Status { get; set; } = SessionStatus.Scheduled;

    public Guid VolunteerId { get; set; }
    public AppUser Volunteer { get; set; } = null!;

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? TopicCode { get; set; }
    public CurriculumTopic? Topic { get; set; }

    public DateTime StartsAt { get; set; }
    public DateTime EndsAt { get; set; }

    /// <summary>Açık derslerde kontenjan; diğer türlerde 1.</summary>
    public int Capacity { get; set; } = 1;

    /// <summary>Video odası adresi (örn. Jitsi).</summary>
    public string? MeetingUrl { get; set; }
    /// <summary>Katılımcılardan biri altyazı istiyorsa açılır.</summary>
    public bool CaptionsEnabled { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public List<SessionParticipant> Participants { get; set; } = [];
}

public class SessionParticipant
{
    public Guid SessionId { get; set; }
    public Session Session { get; set; } = null!;

    public Guid StudentId { get; set; }
    public AppUser Student { get; set; } = null!;

    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Birebir özel konu anlatımı / mentorluk talebi. Öğrenci ile eğitmen
/// arasında tarih-saat önerileri karşılıklı gidip gelir.
/// </summary>
public class PrivateRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid StudentId { get; set; }
    public AppUser Student { get; set; } = null!;

    public Guid VolunteerId { get; set; }
    public AppUser Volunteer { get; set; } = null!;

    public ExpertiseKind Kind { get; set; }
    public string? TopicCode { get; set; }
    public CurriculumTopic? Topic { get; set; }
    public string Message { get; set; } = string.Empty;

    public PrivateRequestStatus Status { get; set; } = PrivateRequestStatus.AwaitingVolunteer;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Kabul edildiğinde oluşturulan oturum (rezervasyon).</summary>
    public Guid? SessionId { get; set; }
    public Session? Session { get; set; }

    public List<PrivateRequestProposal> Proposals { get; set; } = [];
}

/// <summary>Birebir talepteki her tarih-saat önerisi / karşı teklif.</summary>
public class PrivateRequestProposal
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PrivateRequestId { get; set; }
    public PrivateRequest PrivateRequest { get; set; } = null!;

    public ProposalParty ProposedBy { get; set; }
    public DateTime StartsAt { get; set; }
    public DateTime EndsAt { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
