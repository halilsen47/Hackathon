using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Lessons;

public record CreateLessonRequest(
    [Required, StringLength(200, MinimumLength = 5)] string Title,
    [StringLength(2000)] string? Description,
    /// <summary>Müfredat konu kodu (örn. "O7-MAT-02"); eğitmenin bu kademe/derste yetkinliği olmalı.</summary>
    [Required] string TopicCode,
    /// <summary>UTC başlangıç zamanı (ileri bir tarih).</summary>
    DateTime StartsAt,
    [Range(15, 180)] int DurationMinutes,
    [Range(2, 100)] int Capacity);

public record LessonQuery(
    EducationLevel? Level = null,
    string? Subject = null,
    string? TopicCode = null,
    /// <summary>true: yalnızca kontenjanı dolmamış dersler.</summary>
    bool OnlyAvailable = false,
    int Page = 1,
    int PageSize = 20);

public record LessonDto(
    Guid Id,
    string Title,
    string? Description,
    string? TopicCode,
    string? TopicName,
    string? Subject,
    EducationLevel? Level,
    int? Grade,
    Guid VolunteerId,
    string VolunteerName,
    double VolunteerRating,
    DateTime StartsAt,
    DateTime EndsAt,
    int Capacity,
    int EnrolledCount,
    SessionStatus Status,
    bool CaptionsEnabled,
    /// <summary>İsteği yapan öğrenci bu derse kayıtlı mı.</summary>
    bool IsEnrolled,
    /// <summary>Yalnızca ders canlıyken, eğitmene ve kayıtlı öğrencilere dolu gelir.</summary>
    string? MeetingUrl);

/// <summary>Kayıtlı öğrencilere giden "lessonStarted" / "lessonCancelled" olaylarının içeriği.</summary>
public record LessonEventDto(Guid LessonId, string Title, DateTime StartsAt, string? MeetingUrl);

public interface ILessonService
{
    Task<LessonDto> CreateAsync(Guid volunteerId, CreateLessonRequest request, CancellationToken ct);
    Task<Common.PagedResult<LessonDto>> SearchAsync(LessonQuery query, Guid userId, CancellationToken ct);
    Task<LessonDto> GetAsync(Guid lessonId, Guid userId, CancellationToken ct);
    /// <summary>Eğitmen: kendi dersleri. Öğrenci: kayıtlı olduğu dersler. (Yaklaşan + son 7 gün)</summary>
    Task<IReadOnlyList<LessonDto>> GetMineAsync(Guid userId, bool isVolunteer, CancellationToken ct);
    Task<LessonDto> EnrollAsync(Guid lessonId, Guid studentId, CancellationToken ct);
    Task<LessonDto> LeaveAsync(Guid lessonId, Guid studentId, CancellationToken ct);
    Task<LessonDto> StartAsync(Guid lessonId, Guid volunteerId, CancellationToken ct);
    Task<LessonDto> CompleteAsync(Guid lessonId, Guid volunteerId, CancellationToken ct);
    Task<LessonDto> CancelAsync(Guid lessonId, Guid volunteerId, CancellationToken ct);
}
