using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Mentor;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Yapay zeka destekli kariyer mentorluğu.</summary>
[ApiController]
[Route("api/mentor")]
[Authorize(Roles = Roles.Student)]
public class MentorController(IMentorService mentor) : ControllerBase
{
    /// <summary>
    /// Mentorluk sohbeti: bölüm/kariyer sorusuna cevap, uygun bölümler ve görüşebileceği gönüllü mentorlar.
    /// Geçmiş sunucuda tutulmaz; frontend tüm geçmişi (en fazla 20 mesaj, son mesaj öğrencinin) gönderir.
    /// Kullanıcı başına dakikada 10 istek. Cevap birkaç saniye sürebilir.
    /// </summary>
    [EnableRateLimiting(RateLimitPolicies.Mentor)]
    [HttpPost("chat")]
    public Task<MentorChatReplyDto> Chat(MentorChatRequest request, CancellationToken ct) =>
        mentor.ChatAsync(User.GetUserId(), request, ct);
}
