using EsitEgitim.Core.Application.Common;

namespace EsitEgitim.Api.Common;

/// <summary>Yüklenen soru fotoğrafının ortak kontrolü (yapay zeka çözümü ve eğitmene giden soru).</summary>
public static class ImageUpload
{
    public const int MaxBytes = 5 * 1024 * 1024;
    /// <summary>Çok parçalı istek için üst sınır (fotoğraf + metin alanları).</summary>
    public const int MaxRequestBytes = MaxBytes + 1024 * 1024;

    /// <summary>Boyutu ve türü (içeriğin ilk baytlarına göre) kontrol eder; baytları ve türü döner.</summary>
    public static async Task<(byte[] Data, string ContentType)> ReadAsync(IFormFile file, CancellationToken ct)
    {
        if (file.Length == 0)
            throw new AppException(400, "Fotoğraf boş.");
        if (file.Length > MaxBytes)
            throw new AppException(413, "Fotoğraf en fazla 5 MB olabilir.");

        using var ms = new MemoryStream((int)file.Length);
        await file.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();
        var type = DetectType(bytes)
                   ?? throw new AppException(400, "Yalnızca JPEG, PNG veya WEBP fotoğraf yüklenebilir.");
        return (bytes, type);
    }

    private static string? DetectType(byte[] b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47
            && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "image/png";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }
}
