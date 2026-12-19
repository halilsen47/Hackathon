using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Domain.Entities;

/// <summary>
/// MEB müfredatındaki bir konu. Kaynak: depo kökündeki shared/curriculum.json
/// (yapay zeka servisi de aynı dosyayı kullanır; Code iki tarafta ortak anahtardır).
/// </summary>
public class CurriculumTopic
{
    /// <summary>Kalıcı kod, örn. "O7-MAT-02".</summary>
    public string Code { get; set; } = string.Empty;
    public EducationLevel Level { get; set; }
    public int Grade { get; set; }
    public string Subject { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
}
