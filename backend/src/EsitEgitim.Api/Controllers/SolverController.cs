using System.ComponentModel.DataAnnotations;
using EsitEgitim.Api.Auth;
using EsitEgitim.Api.Common;
using EsitEgitim.Core.Application.Solver;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Yapay zeka ile soru çözümü (fotoğraflı veya yazılı).</summary>
[ApiController]
[Route("api/solver")]
[Authorize(Roles = Roles.Student)]
[EnableRateLimiting(RateLimitPolicies.Solve)]
public class SolverController(ISolverService solver) : ControllerBase
{
    /// <summary>Fotoğraf yükleme formu.</summary>
    public class SolvePhotoForm
    {
        /// <summary>Sorunun fotoğrafı: jpeg, png veya webp; en fazla 5 MB.</summary>
        [Required] public IFormFile Image { get; set; } = null!;
        /// <summary>İsteğe bağlı metin: öğrencinin yazdığı açıklama/soru (ör. "2. soru", "sadece b şıkkı").</summary>
        [StringLength(2000)] public string? Note { get; set; }
    }

    /// <summary>
    /// Fotoğrafı çekilen soruyu okur ve adım adım çözer. Fotoğraf saklanmaz.
    /// Kullanıcı başına dakikada 5 istek. Cevap 10-60 sn sürebilir.
    /// </summary>
    [HttpPost("photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(ImageUpload.MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = ImageUpload.MaxRequestBytes)]
    public async Task<SolveResultDto> Photo([FromForm] SolvePhotoForm form, CancellationToken ct)
    {
        var (bytes, mime) = await ImageUpload.ReadAsync(form.Image, ct);
        return await solver.SolvePhotoAsync(User.GetUserId(), bytes, mime, form.Note, ct);
    }

    /// <summary>
    /// Yazılı soruyu çözer. Fotoğraftan okunan metni düzeltip tekrar çözdürmek için de kullanılır.
    /// Kullanıcı başına dakikada 5 istek (fotoğrafla ortak).
    /// </summary>
    [HttpPost("text")]
    public Task<SolveResultDto> Text(SolveTextRequest request, CancellationToken ct) =>
        solver.SolveTextAsync(User.GetUserId(), request, ct);
}
