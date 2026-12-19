using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Volunteers;

/// <summary>
/// Kind = Curriculum → Level ve Subject zorunlu, TopicCode isteğe bağlı.
/// Kind = Mentorship → MentorshipField zorunlu (örn. "Bilgisayar Mühendisliği").
/// </summary>
public record ExpertiseInput(
    ExpertiseKind Kind,
    EducationLevel? Level,
    [StringLength(80)] string? Subject,
    [StringLength(20)] string? TopicCode,
    [StringLength(150)] string? MentorshipField);

/// <summary>Saatler "HH:mm" biçiminde, örn. "19:00".</summary>
public record AvailabilityInput(
    DayOfWeek DayOfWeek,
    [Required] string StartTime,
    [Required] string EndTime);

public record ExpertiseDto(
    Guid Id,
    ExpertiseKind Kind,
    EducationLevel? Level,
    string? Subject,
    string? TopicCode,
    string? TopicName,
    string? MentorshipField);

public record AvailabilityDto(DayOfWeek DayOfWeek, string StartTime, string EndTime);

/// <summary>Gönüllünün kendi profili ve admin incelemesi için tam görünüm.</summary>
public record VolunteerProfileDto(
    Guid UserId,
    string FullName,
    string Email,
    DateTime RegisteredAt,
    string? University,
    string Department,
    string? Occupation,
    string? Bio,
    VolunteerApprovalStatus ApprovalStatus,
    DateTime? ReviewedAt,
    string? ReviewNote,
    PresenceStatus Presence,
    double RatingAverage,
    int RatingCount,
    IReadOnlyList<ExpertiseDto> Expertises,
    IReadOnlyList<AvailabilityDto> Availability);

/// <summary>Öğrencilerin gördüğü herkese açık gönüllü profili (e-posta yok).</summary>
public record VolunteerPublicDto(
    Guid UserId,
    string FullName,
    string? University,
    string Department,
    string? Occupation,
    string? Bio,
    PresenceStatus Presence,
    double RatingAverage,
    int RatingCount,
    IReadOnlyList<ExpertiseDto> Expertises,
    IReadOnlyList<AvailabilityDto> Availability);

public record UpdateVolunteerProfileRequest(
    [StringLength(150)] string? University,
    [Required, StringLength(150, MinimumLength = 2)] string Department,
    [StringLength(150)] string? Occupation,
    [StringLength(2000)] string? Bio,
    [Required, MinLength(1)] List<ExpertiseInput> Expertises,
    [Required, MinLength(1)] List<AvailabilityInput> Availability);

public record VolunteerSearchQuery(
    EducationLevel? Level,
    string? Subject,
    string? MentorshipField,
    bool OnlyAvailable = false,
    int Page = 1,
    int PageSize = 20);

public interface IVolunteerService
{
    Task<VolunteerProfileDto> GetMineAsync(Guid userId, CancellationToken ct);
    Task<VolunteerProfileDto> UpdateMineAsync(Guid userId, UpdateVolunteerProfileRequest request, CancellationToken ct);
    /// <summary>Yalnızca onaylı ve yasaklı olmayan gönüllüler listelenir.</summary>
    Task<PagedResult<VolunteerPublicDto>> SearchAsync(VolunteerSearchQuery query, CancellationToken ct);
    Task<VolunteerPublicDto> GetPublicAsync(Guid volunteerId, CancellationToken ct);
}
