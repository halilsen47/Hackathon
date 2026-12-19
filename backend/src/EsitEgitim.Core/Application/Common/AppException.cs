namespace EsitEgitim.Core.Application.Common;

/// <summary>
/// İş kuralı hatası. API katmanı bunu HTTP durum koduyla birlikte
/// ProblemDetails (RFC 7807) cevabına çevirir.
/// </summary>
public class AppException(int statusCode, string title, string? detail = null)
    : Exception(detail ?? title)
{
    public int StatusCode { get; } = statusCode;
    public string Title { get; } = title;
    public string? Detail { get; } = detail;

    /// <summary>Alan bazlı doğrulama hataları (alan adı → mesajlar).</summary>
    public IDictionary<string, string[]>? Errors { get; init; }

    public static AppException NotFound(string what) => new(404, $"{what} bulunamadı.");
    public static AppException Conflict(string message) => new(409, message);
    public static AppException Forbidden(string message) => new(403, message);
    public static AppException Unauthorized(string message) => new(401, message);
}

/// <summary>Birden çok doğrulama hatasını toplayıp tek seferde fırlatır.</summary>
public class ValidationErrors
{
    private readonly Dictionary<string, List<string>> _errors = new();

    public void Add(string field, string message)
    {
        if (!_errors.TryGetValue(field, out var list))
            _errors[field] = list = [];
        list.Add(message);
    }

    public bool HasErrors => _errors.Count > 0;

    public void ThrowIfAny()
    {
        if (!HasErrors) return;
        throw new AppException(400, "Doğrulama hatası", "Gönderilen bilgilerde hatalar var.")
        {
            Errors = _errors.ToDictionary(kv => kv.Key, kv => kv.Value.ToArray())
        };
    }
}

public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
