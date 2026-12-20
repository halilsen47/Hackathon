using EsitEgitim.Core.Application.Ai;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Solver;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Solver;

/// <summary>
/// Fotoğraflı veya yazılı soru çözümü. Yapay zekaya yalnızca soru (fotoğraf/metin) ve öğrencinin
/// kademe/sınıfı gider; ad, e-posta gibi kişisel bilgiler gitmez. Fotoğraf saklanmaz.
/// </summary>
public class SolverService(AppDbContext db, IAiClient ai) : ISolverService
{
    public async Task<SolveResultDto> SolvePhotoAsync(Guid studentId, byte[] image, string mimeType, string? note, CancellationToken ct)
    {
        var student = await StudentAsync(studentId, ct);
        var text = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        return Map(await ai.SolveAsync(new AiSolveRequest(Convert.ToBase64String(image), mimeType, text, student), ct));
    }

    public async Task<SolveResultDto> SolveTextAsync(Guid studentId, SolveTextRequest request, CancellationToken ct)
    {
        var student = await StudentAsync(studentId, ct);
        return Map(await ai.SolveAsync(new AiSolveRequest(null, null, request.Text.Trim(), student), ct));
    }

    private async Task<AiSolveStudent> StudentAsync(Guid studentId, CancellationToken ct)
    {
        var s = await db.StudentProfiles.AsNoTracking()
                    .Where(p => p.UserId == studentId)
                    .Select(p => new { p.Level, p.Grade })
                    .FirstOrDefaultAsync(ct)
                ?? throw AppException.NotFound("Öğrenci profili");
        return new AiSolveStudent(s.Level, s.Grade);
    }

    private static SolveResultDto Map(AiSolveResult r) => new(
        (r.RecognizedText ?? "").Trim(),
        string.IsNullOrWhiteSpace(r.Subject) ? null : r.Subject.Trim(),
        (r.Answer ?? "").Trim(),
        string.IsNullOrWhiteSpace(r.Explanation) ? "Şu an çözüm üretilemedi, biraz sonra tekrar dener misin?" : r.Explanation.Trim(),
        r.Confident && !string.IsNullOrWhiteSpace(r.Answer),
        r.Source);
}
