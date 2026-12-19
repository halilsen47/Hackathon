using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Live;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EsitEgitim.Api.Controllers;

[ApiController]
[Route("api/sessions")]
[Authorize]
public class SessionsController(ILiveSessionService live) : ControllerBase
{
    /// <summary>
    /// Kullanıcının şu an canlı oturumu (anlık soru veya açık ders; eğitmen ya da öğrenci olarak).
    /// Yoksa 204. Sayfa yenilenince oturum odasına geri dönmek için.
    /// </summary>
    [HttpGet("active")]
    public async Task<ActionResult<ActiveSessionDto>> Active(CancellationToken ct) =>
        await live.GetActiveAsync(User.GetUserId(), ct) is { } s ? Ok(s) : NoContent();
}
