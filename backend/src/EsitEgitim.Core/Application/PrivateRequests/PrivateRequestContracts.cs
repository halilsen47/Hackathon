using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.PrivateRequests;

/// <summary>Öğrencinin bir gönüllüden birebir ders / mentorluk görüşmesi istemesi.</summary>
public record CreatePrivateRequest(
    Guid VolunteerId,
    /// <summary>Curriculum: ders anlatımı (TopicCode zorunlu). Mentorship: kariyer görüşmesi.</summary>
    ExpertiseKind Kind,
    string? TopicCode,
    [Required, StringLength(2000, MinimumLength = 10)] string Message,
    /// <summary>Önerilen başlangıç (UTC): en az 30 dk, en fazla 30 gün sonra.</summary>
    DateTime StartsAt,
    [Range(15, 120)] int DurationMinutes,
    [StringLength(500)] string? Note);

/// <summary>Karşı teklif: yeni tarih-saat önerisi.</summary>
public record ProposeTimeRequest(DateTime StartsAt, [Range(15, 120)] int DurationMinutes, [StringLength(500)] string? Note);

public record PrivateRequestNoteRequest([StringLength(500)] string? Note);

public record ProposalDto(
    Guid Id,
    ProposalParty ProposedBy,
    DateTime StartsAt,
    DateTime EndsAt,
    string? Note,
    /// <summary>Gönüllünün haftalık müsaitlik saatlerine (Türkiye saati) uyuyor mu. Uymasa da önerilebilir.</summary>
    bool WithinAvailability,
    DateTime CreatedAt);

public record PrivateSessionDto(Guid SessionId, SessionStatus Status, DateTime StartsAt, DateTime EndsAt, bool CaptionsEnabled,
    /// <summary>Yalnızca oturum canlıyken dolu.</summary>
    string? MeetingUrl);

public record PrivateRequestDto(
    Guid Id,
    PrivateRequestStatus Status,
    ExpertiseKind Kind,
    string? TopicCode,
    string? TopicName,
    string? Subject,
    string Message,
    Guid StudentId,
    string StudentName,
    EducationLevel? StudentLevel,
    int? StudentGrade,
    Guid VolunteerId,
    string VolunteerName,
    string VolunteerDepartment,
    /// <summary>Sıra isteği yapan kullanıcıda mı (kabul / karşı teklif / ret yapabilir).</summary>
    bool IsMyTurn,
    /// <summary>Son (geçerli) öneri.</summary>
    ProposalDto CurrentProposal,
    IReadOnlyList<ProposalDto> Proposals,
    /// <summary>Kabul edildiyse oluşan oturum.</summary>
    PrivateSessionDto? Session,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public interface IPrivateRequestService
{
    Task<PrivateRequestDto> CreateAsync(Guid studentId, CreatePrivateRequest request, CancellationToken ct);
    /// <summary>Öğrenci: gönderdikleri. Gönüllü: aldıkları. activeOnly: bekleyen + kabul edilip bitmemiş.</summary>
    Task<IReadOnlyList<PrivateRequestDto>> GetMineAsync(Guid userId, bool activeOnly, CancellationToken ct);
    Task<PrivateRequestDto> GetAsync(Guid id, Guid userId, CancellationToken ct);
    Task<PrivateRequestDto> AcceptAsync(Guid id, Guid userId, CancellationToken ct);
    Task<PrivateRequestDto> CounterAsync(Guid id, Guid userId, ProposeTimeRequest request, CancellationToken ct);
    Task<PrivateRequestDto> RejectAsync(Guid id, Guid volunteerId, string? note, CancellationToken ct);
    Task<PrivateRequestDto> CancelAsync(Guid id, Guid userId, string? note, CancellationToken ct);
    Task<PrivateRequestDto> StartAsync(Guid id, Guid volunteerId, CancellationToken ct);
    Task<PrivateRequestDto> CompleteAsync(Guid id, Guid volunteerId, CancellationToken ct);
}
