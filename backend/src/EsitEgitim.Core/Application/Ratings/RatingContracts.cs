using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Ratings;

public record CreateRatingRequest(
    [Range(1, 5)] int Score,
    [StringLength(1000)] string? Comment,
    /// <summary>
    /// Öğrenci için boş bırakılır (eğitmen puanlanır). Eğitmen için puanlanan öğrenci;
    /// oturumda tek öğrenci varsa boş bırakılabilir.
    /// </summary>
    Guid? RateeId = null);

public record RatingDto(
    Guid Id,
    Guid SessionId,
    Guid RaterId,
    Guid RateeId,
    int Score,
    string? Comment,
    DateTime CreatedAt);

/// <summary>Kullanıcının henüz puanlamadığı, son 7 günde biten oturum.</summary>
public record PendingRatingDto(
    Guid SessionId,
    SessionType SessionType,
    string Title,
    DateTime EndedAt,
    Guid RateeId,
    string RateeName);

/// <summary>Gönüllü profilinde görünen değerlendirme (puanlayanın yalnızca adı).</summary>
public record VolunteerReviewDto(
    int Score,
    string? Comment,
    string RaterFirstName,
    SessionType SessionType,
    DateTime CreatedAt);

public interface IRatingService
{
    Task<RatingDto> CreateAsync(Guid sessionId, Guid raterId, CreateRatingRequest request, CancellationToken ct);
    Task<IReadOnlyList<PendingRatingDto>> GetPendingAsync(Guid userId, CancellationToken ct);
    Task<PagedResult<VolunteerReviewDto>> GetVolunteerReviewsAsync(Guid volunteerId, int page, int pageSize, CancellationToken ct);
}
