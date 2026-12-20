using System.ComponentModel.DataAnnotations;

namespace EsitEgitim.Core.Application.Solver;

/// <summary>Yazılı soru ya da fotoğraftan okunup öğrencinin düzelttiği metin.</summary>
public record SolveTextRequest([Required, StringLength(2000, MinimumLength = 3)] string Text);

/// <summary>Yapay zekanın çözümü. Answer/Explanation Markdown olabilir (formüller $...$).</summary>
public record SolveResultDto(
    /// <summary>Fotoğraftan okunan (veya gönderilen) soru metni; öğrenci düzeltip tekrar çözdürebilir.</summary>
    string RecognizedText,
    string? Subject,
    /// <summary>Kısa sonuç; çözülemediyse boş.</summary>
    string Answer,
    /// <summary>Adım adım çözüm (Markdown + $formül$).</summary>
    string Explanation,
    /// <summary>false: yapay zeka emin değil ya da fotoğraf okunamadı → uyarı göster.</summary>
    bool Confident,
    /// <summary>"gemini", "llm", "fallback" veya "backend" (servise ulaşılamadı).</summary>
    string Source);

public interface ISolverService
{
    Task<SolveResultDto> SolvePhotoAsync(Guid studentId, byte[] image, string mimeType, string? note, CancellationToken ct);
    Task<SolveResultDto> SolveTextAsync(Guid studentId, SolveTextRequest request, CancellationToken ct);
}
