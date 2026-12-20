using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using EsitEgitim.Core.Application.Ai;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EsitEgitim.Infrastructure.Ai;

public class AiOptions
{
    public const string Section = "Ai";
    /// <summary>"Mock" (varsayılan) veya "Http".</summary>
    public string Mode { get; set; } = "Mock";
    public string BaseUrl { get; set; } = "http://127.0.0.1:8000/"; // localhost: Windows önce IPv6 dener, uvicorn yalnız IPv4 dinler → her çağrıda ~2 sn kayıp
    /// <summary>/analyze ve /rank için bekleme süresi (öğrenci bu sırada bekler).</summary>
    public int TimeoutSeconds { get; set; } = 8;
    /// <summary>/mentor/chat için bekleme süresi (cevap metni üretildiği için daha uzun).</summary>
    public int MentorTimeoutSeconds { get; set; } = 90;
    /// <summary>/solve için bekleme süresi (fotoğraf okuma + çözüm).</summary>
    public int SolveTimeoutSeconds { get; set; } = 60;
}

/// <summary>
/// Yapay zeka servisi hazır olana kadar (ve o servis çökerse) kullanılan basit
/// kural tabanlı analiz: soru metnindeki kelimeleri müfredattaki konu adlarıyla
/// eşleştirir; eğitmenleri yetkinlik uyumu ve puana göre sıralar.
/// </summary>
public class MockAiClient(AppDbContext db) : IAiClient
{
    /// <summary>
    /// Yapay zeka servisine ulaşılamazken mentorluk sohbeti: sabit bir cevap ve öğrencinin
    /// mesajlarındaki/ilgi alanlarındaki kelimelerle mentorluk alanı veya bölümü eşleşen mentorlar.
    /// </summary>
    public Task<AiMentorChatResult> MentorChatAsync(AiMentorChatRequest request, CancellationToken ct)
    {
        var words = Tokenize(string.Join(' ', request.Messages.Where(m => m.Role == "user").TakeLast(3).Select(m => m.Content))
                             + " " + request.Student.Interests);
        var matches = request.Mentors
            .Select(m => new
            {
                Mentor = m,
                Hits = m.MentorshipFields.Append(m.Department)
                    .Select(f => (Field: f, Score: Matches(Tokenize(f), words)))
                    .OrderByDescending(x => x.Score).First()
            })
            .Where(x => x.Hits.Score > 0)
            .OrderByDescending(x => x.Hits.Score).ThenByDescending(x => x.Mentor.IsAvailable).ThenByDescending(x => x.Mentor.RatingAverage)
            .Take(3)
            .Select(x => new AiSuggestedMentor(x.Mentor.VolunteerId, x.Hits.Field, Math.Min(1, 0.3 * x.Hits.Score)))
            .ToList();

        var reply = matches.Count > 0
            ? "Yapay zeka mentoru şu an yanıt veremiyor. Yazdıklarına göre aşağıdaki gönüllü mentorlarla görüşerek ilk elden bilgi alabilirsin."
            : "Yapay zeka mentoru şu an yanıt veremiyor. Biraz sonra tekrar dene ya da mentorluk veren gönüllüleri incele.";
        return Task.FromResult(new AiMentorChatResult(reply, matches.Select(m => m.Field).Distinct().ToList(), matches, "backend"));
    }

    /// <summary>Yapay zeka servisine ulaşılamazken soru çözümü: çözüm yok, gönüllüye yönlendirme.</summary>
    public Task<AiSolveResult> SolveAsync(AiSolveRequest request, CancellationToken ct) =>
        Task.FromResult(new AiSolveResult(
            request.ImageBase64 is null ? request.Text?.Trim() ?? "" : "",
            null,
            "",
            "Yapay zeka şu an soruyu çözemiyor. Biraz sonra tekrar deneyebilir ya da soruyu gönüllü bir eğitmene sorabilirsin.",
            false,
            "backend"));

    private static readonly CultureInfo Tr = new("tr-TR");
    private static readonly char[] Separators = " \t\r\n.,;:!?()[]{}\"'/\\+-*=<>%^".ToCharArray();

    public async Task<AnalyzeResult> AnalyzeAsync(AnalyzeRequest request, CancellationToken ct)
    {
        var words = Tokenize(request.Text);
        var topics = await db.CurriculumTopics.AsNoTracking()
            .Where(t => t.Level == request.Level).ToListAsync(ct);

        string? bestCode = null;
        var bestScore = 0.0;
        foreach (var t in topics)
        {
            var score = 2.0 * Matches(Tokenize(t.Topic), words) + Matches(Tokenize(t.Unit), words);
            if (score == 0) continue;
            score += Math.Abs(t.Grade - request.Grade) switch { 0 => 0.5, 1 => 0.25, _ => 0 };
            if (score > bestScore) (bestScore, bestCode) = (score, t.Code);
        }

        var difficulty = request.Text.Length switch { < 120 => 2, < 400 => 3, _ => 4 };
        return bestScore >= 2
            ? new AnalyzeResult(bestCode, difficulty, Math.Min(0.9, 0.3 + 0.15 * bestScore))
            : new AnalyzeResult(null, difficulty, 0.2);
    }

    public Task<IReadOnlyList<RankedVolunteer>> RankAsync(RankRequest request, CancellationToken ct)
    {
        var q = request.Question;
        IReadOnlyList<RankedVolunteer> ranked = request.Candidates
            .Select(c =>
            {
                var match = c.Expertises
                    .Where(e => e.Kind == ExpertiseKind.Curriculum && e.Level == q.Level)
                    .Select(e => q.TopicCode != null && e.TopicCode == q.TopicCode ? 1.0
                        : q.Subject != null && e.Subject == q.Subject ? 0.8
                        : 0.4)
                    .DefaultIfEmpty(0).Max();
                var rating = c.RatingCount == 0 ? 0.6 : c.RatingAverage / 5.0;
                return new RankedVolunteer(c.VolunteerId, Math.Round(0.7 * match + 0.3 * rating, 3));
            })
            .OrderByDescending(r => r.Score)
            .ToList();
        return Task.FromResult(ranked);
    }

    private static List<string> Tokenize(string text) =>
        text.ToLower(Tr).Split(Separators, StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w.Length >= 3).ToList();

    /// <summary>Konu kelimesinin ilk 5 harfi (Türkçe ekleri tolere etmek için) metinde geçiyor mu.</summary>
    private static int Matches(List<string> topicWords, List<string> textWords) =>
        topicWords.Count(tw =>
        {
            var stem = tw.Length > 5 ? tw[..5] : tw;
            return textWords.Any(w => w.StartsWith(stem, StringComparison.Ordinal));
        });
}

/// <summary>
/// Gerçek yapay zeka servisi (docs/ai-contract.md). Hata veya zaman aşımında
/// akış durmasın diye MockAiClient'a düşer.
/// </summary>
public class HttpAiClient(
    HttpClient http,
    MockAiClient fallback,
    Microsoft.Extensions.Options.IOptions<AiOptions> options,
    ILogger<HttpAiClient> logger) : IAiClient
{
    private readonly AiOptions _opt = options.Value;

    public async Task<AiMentorChatResult> MentorChatAsync(AiMentorChatRequest request, CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(_opt.MentorTimeoutSeconds));
            using var response = await http.PostAsJsonAsync("mentor/chat", request, Json, timeout.Token);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<AiMentorChatResult>(Json, timeout.Token)
                   ?? throw new JsonException("Boş cevap.");
        }
        catch (Exception ex) when (IsServiceError(ex, ct))
        {
            logger.LogWarning("Yapay zeka /mentor/chat çağrısı başarısız ({Error}); yedek cevap kullanılıyor.", ex.Message);
            return await fallback.MentorChatAsync(request, ct);
        }
    }

    public async Task<AiSolveResult> SolveAsync(AiSolveRequest request, CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(_opt.SolveTimeoutSeconds));
            using var response = await http.PostAsJsonAsync("solve", request, Json, timeout.Token);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<AiSolveResult>(Json, timeout.Token)
                   ?? throw new JsonException("Boş cevap.");
        }
        catch (Exception ex) when (IsServiceError(ex, ct))
        {
            logger.LogWarning("Yapay zeka /solve çağrısı başarısız ({Error}); yedek cevap kullanılıyor.", ex.Message);
            return await fallback.SolveAsync(request, ct);
        }
    }

    private CancellationTokenSource Timeout(CancellationToken ct)
    {
        var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(_opt.TimeoutSeconds));
        return cts;
    }

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    public async Task<AnalyzeResult> AnalyzeAsync(AnalyzeRequest request, CancellationToken ct)
    {
        try
        {
            using var timeout = Timeout(ct);
            using var response = await http.PostAsJsonAsync("analyze", request, Json, timeout.Token);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<AnalyzeResult>(Json, timeout.Token)
                   ?? throw new JsonException("Boş cevap.");
        }
        catch (Exception ex) when (IsServiceError(ex, ct))
        {
            logger.LogWarning("Yapay zeka /analyze çağrısı başarısız ({Error}); yedek analiz kullanılıyor.", ex.Message);
            return await fallback.AnalyzeAsync(request, ct);
        }
    }

    public async Task<IReadOnlyList<RankedVolunteer>> RankAsync(RankRequest request, CancellationToken ct)
    {
        try
        {
            using var timeout = Timeout(ct);
            using var response = await http.PostAsJsonAsync("rank", request, Json, timeout.Token);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadFromJsonAsync<RankResponse>(Json, timeout.Token)
                       ?? throw new JsonException("Boş cevap.");
            return body.Ranking ?? throw new JsonException("Sıralama listesi yok.");
        }
        catch (Exception ex) when (IsServiceError(ex, ct))
        {
            logger.LogWarning("Yapay zeka /rank çağrısı başarısız ({Error}); yedek sıralama kullanılıyor.", ex.Message);
            return await fallback.RankAsync(request, ct);
        }
    }

    private static bool IsServiceError(Exception ex, CancellationToken ct) =>
        !ct.IsCancellationRequested
        && ex is HttpRequestException or OperationCanceledException or JsonException or NotSupportedException;

    private sealed record RankResponse(List<RankedVolunteer> Ranking);
}
