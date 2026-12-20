using System.ComponentModel.DataAnnotations;
using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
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
    public const int MaxImageBytes = 5 * 1024 * 1024;

    /// <summary>Fotoğraf yükleme formu.</summary>
    public class SolvePhotoForm
    {
        /// <summary>Sorunun fotoğrafı: jpeg, png veya webp; en fazla 5 MB.</summary>
        [Required] public IFormFile Image { get; set; } = null!;
        /// <summary>İsteğe bağlı not (ör. "2. soru", "sadece b şıkkı").</summary>
        [StringLength(500)] public string? Note { get; set; }
    }

    /// <summary>
    /// Fotoğrafı çekilen soruyu okur ve adım adım çözer. Fotoğraf saklanmaz.
    /// Kullanıcı başına dakikada 5 istek. Cevap 10-60 sn sürebilir.
    /// </summary>
    [HttpPost("photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxImageBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxImageBytes + 1024 * 1024)]
    public async Task<SolveResultDto> Photo([FromForm] SolvePhotoForm form, CancellationToken ct)
    {
        if (form.Image.Length == 0)
            throw new AppException(400, "Fotoğraf boş.");
        if (form.Image.Length > MaxImageBytes)
            throw new AppException(413, "Fotoğraf en fazla 5 MB olabilir.");

        using var ms = new MemoryStream((int)form.Image.Length);
        await form.Image.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();
        var mime = DetectImageType(bytes)
                   ?? throw new AppException(400, "Yalnızca JPEG, PNG veya WEBP fotoğraf yüklenebilir.");

        return await solver.SolvePhotoAsync(User.GetUserId(), bytes, mime, form.Note, ct);
    }

    /// <summary>
    /// Yazılı soruyu çözer. Fotoğraftan okunan metni düzeltip tekrar çözdürmek için de kullanılır.
    /// Kullanıcı başına dakikada 5 istek (fotoğrafla ortak).
    /// </summary>
    [HttpPost("text")]
    public Task<SolveResultDto> Text(SolveTextRequest request, CancellationToken ct) =>
        solver.SolveTextAsync(User.GetUserId(), request, ct);

    /// <summary>Dosya türünü uzantıya/başlığa değil içeriğin ilk baytlarına göre belirler.</summary>
    private static string? DetectImageType(byte[] b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47
            && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "image/png";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }
}
