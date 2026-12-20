using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Questions;

/// <param name="Subject">İsteğe bağlı ders ipucu (ör. yapay zeka çözümünün <c>subject</c>'i): müfredatta konu bulunamazsa eşleştirmede kullanılır.</param>
public record CreateQuestionRequest(
    [Required, StringLength(2000, MinimumLength = 10)] string Text,
    [StringLength(64)] string? Subject = null);

public record SetPresenceRequest(PresenceStatus Presence);

/// <summary>Oturum (video odası) bilgisi.</summary>
public record SessionInfoDto(
    Guid Id,
    string Title,
    string? MeetingUrl,
    Guid VolunteerId,
    string VolunteerName,
    Guid StudentId,
    string StudentName,
    bool CaptionsEnabled,
    DateTime StartsAt,
    SessionStatus Status);

/// <summary>Anlık soru ve güncel durumu.</summary>
public record QuestionDto(
    Guid Id,
    string Text,
    QuestionStatus Status,
    string? TopicCode,
    string? TopicName,
    string? Subject,
    int? Difficulty,
    double? AnalysisConfidence,
    /// Şimdiye kadar kaç eğitmene teklif edildiği.
    int AttemptCount,
    DateTime CreatedAt,
    DateTime? ClosedAt,
    SessionInfoDto? Session,
    /// Soruya fotoğraf eklendiyse true: GET /api/questions/{id}/image
    bool HasImage);

/// <summary>Eğitmenin ekranına düşen çağrı.</summary>
public record IncomingOfferDto(
    Guid OfferId,
    Guid QuestionId,
    string Text,
    string? TopicCode,
    string? TopicName,
    string? Subject,
    EducationLevel Level,
    int Grade,
    int? Difficulty,
    string StudentFirstName,
    bool NeedsCaptions,
    DateTime ExpiresAt,
    /// Soruya fotoğraf eklendiyse true: GET /api/questions/{QuestionId}/image
    bool HasImage);

/// <summary>Soru fotoğrafı (baytlar ve tür).</summary>
public record QuestionImageFile(byte[] Data, string ContentType);

/// <summary>
/// Anlık soru çözümü akışı:
/// soru → yapay zeka analizi → aday eğitmenler (kurallar) → yapay zeka sıralaması →
/// sırayla teklif (eğitmen Busy olarak rezerve edilir) → kabul: oturum açılır /
/// red veya zaman aşımı: sıradaki eğitmen → liste biterse NoVolunteer.
/// </summary>
public interface IQuestionService
{
    // Öğrenci
    Task<QuestionDto> CreateAsync(Guid studentId, CreateQuestionRequest request, CancellationToken ct);
    /// <summary>Fotoğraflı soru. Metin isteğe bağlı; kısaysa konu analizi için fotoğraf yapay zekaya okutulur.</summary>
    Task<QuestionDto> CreateWithImageAsync(Guid studentId, string? text, string? subject, byte[] image, string contentType, CancellationToken ct);
    Task<QuestionDto?> GetCurrentForStudentAsync(Guid studentId, CancellationToken ct);
    Task<QuestionDto> CancelAsync(Guid questionId, Guid studentId, CancellationToken ct);

    // Ortak
    Task<QuestionDto> GetAsync(Guid questionId, Guid userId, bool isAdmin, CancellationToken ct);
    /// <summary>Soru fotoğrafı: sahibi öğrenci, çağrı alan eğitmen veya admin.</summary>
    Task<QuestionImageFile> GetImageAsync(Guid questionId, Guid userId, bool isAdmin, CancellationToken ct);
    /// <summary>Oturumu bitirir; öğrenci veya eğitmen çağırabilir. Eğitmen tekrar müsait olur.</summary>
    Task<QuestionDto> CompleteAsync(Guid questionId, Guid userId, CancellationToken ct);

    // Eğitmen
    Task<PresenceStatus> SetPresenceAsync(Guid volunteerId, PresenceStatus presence, CancellationToken ct);
    Task<IncomingOfferDto?> GetCurrentOfferAsync(Guid volunteerId, CancellationToken ct);
    Task<QuestionDto> AcceptOfferAsync(Guid offerId, Guid volunteerId, CancellationToken ct);
    Task RejectOfferAsync(Guid offerId, Guid volunteerId, CancellationToken ct);

    // Arka plan
    /// <summary>Süresi dolan teklifleri kapatır ve soruyu sıradaki eğitmene aktarır.</summary>
    Task<int> ExpireOffersAsync(CancellationToken ct);
}
