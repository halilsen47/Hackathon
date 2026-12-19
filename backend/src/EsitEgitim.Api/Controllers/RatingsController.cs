using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Ratings;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Oturum sonu çift yönlü puanlama.</summary>
[ApiController]
[Route("api")]
[Authorize]
public class RatingsController(IRatingService ratings) : ControllerBase
{
    /// <summary>
    /// Tamamlanmış oturumu puanlar (1-5, isteğe bağlı yorum). Öğrenci eğitmeni puanlar;
    /// eğitmen öğrenciyi puanlar (birden çok katılımcıda rateeId gerekir). Bitişten sonra 7 gün içinde, bir kez.
    /// </summary>
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("sessions/{sessionId:guid}/ratings")]
    public Task<RatingDto> Create(Guid sessionId, CreateRatingRequest request, CancellationToken ct) =>
        ratings.CreateAsync(sessionId, User.GetUserId(), request, ct);

    /// <summary>Kullanıcının henüz puanlamadığı, son 7 günde biten oturumlar (puanlama hatırlatması).</summary>
    [HttpGet("ratings/pending")]
    public Task<IReadOnlyList<PendingRatingDto>> Pending(CancellationToken ct) =>
        ratings.GetPendingAsync(User.GetUserId(), ct);

    /// <summary>Gönüllünün aldığı değerlendirmeler (en yeni önce; puanlayanın yalnızca adı).</summary>
    [HttpGet("volunteers/{volunteerId:guid}/ratings")]
    public Task<PagedResult<VolunteerReviewDto>> VolunteerReviews(
        Guid volunteerId, [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default) =>
        ratings.GetVolunteerReviewsAsync(volunteerId, page, pageSize, ct);
}
