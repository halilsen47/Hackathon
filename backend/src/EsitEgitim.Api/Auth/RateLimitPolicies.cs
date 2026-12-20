using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Auth;

/// <summary>Dakika başına istek sınırları (appsettings.json → "RateLimits").</summary>
public class RateLimitOptions
{
    public const string Section = "RateLimits";

    /// <summary>Tüm API: kullanıcı (giriş yapmamışsa IP) başına.</summary>
    public int GlobalPerMinute { get; set; } = 120;
    /// <summary>Kayıt/giriş: IP başına (kaba kuvvet ve spam kayıt koruması).</summary>
    public int AuthPerMinute { get; set; } = 10;
    /// <summary>Soru gönderme: kullanıcı başına.</summary>
    public int QuestionPerMinute { get; set; } = 3;
    /// <summary>Yazma işlemleri (ders açma, kayıt, puanlama, profil/durum güncelleme): kullanıcı başına.</summary>
    public int WritePerMinute { get; set; } = 20;
    /// <summary>Mentorluk sohbeti (yapay zeka metin üretir, pahalı): kullanıcı başına.</summary>
    public int MentorPerMinute { get; set; } = 10;
    /// <summary>Soru çözümü (fotoğraf okuma + çözüm, en pahalı çağrı): kullanıcı başına.</summary>
    public int SolvePerMinute { get; set; } = 5;
}

public static class RateLimitPolicies
{
    public const string Auth = "auth";
    public const string Question = "question";
    public const string Write = "write";
    public const string Mentor = "mentor";
    public const string Solve = "solve";

    public static IServiceCollection AddAppRateLimiting(this IServiceCollection services, IConfiguration config)
    {
        var opt = config.GetSection(RateLimitOptions.Section).Get<RateLimitOptions>() ?? new RateLimitOptions();

        return services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.OnRejected = async (ctx, ct) =>
            {
                if (ctx.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    ctx.HttpContext.Response.Headers.RetryAfter = ((int)retryAfter.TotalSeconds).ToString();
                await ctx.HttpContext.Response.WriteAsJsonAsync(new
                {
                    status = 429,
                    title = "Çok fazla istek gönderdiniz. Lütfen biraz bekleyip tekrar deneyin."
                }, ct);
            };

            // Genel sınır: bir kullanıcının API'yi istekle boğmasını engeller.
            // SignalR (kendi saniyelik sınırları var), sağlık kontrolü ve Swagger hariç.
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            {
                var path = http.Request.Path;
                if (path.StartsWithSegments("/hubs") || path.StartsWithSegments("/health") || path.StartsWithSegments("/swagger"))
                    return RateLimitPartition.GetNoLimiter("unlimited");
                return PerMinute("global:" + UserOrIp(http), opt.GlobalPerMinute);
            });

            o.AddPolicy(Auth, http => PerMinute(http.Connection.RemoteIpAddress?.ToString() ?? "unknown", opt.AuthPerMinute));
            o.AddPolicy(Question, http => PerMinute(UserOrIp(http), opt.QuestionPerMinute));
            o.AddPolicy(Write, http => PerMinute(UserOrIp(http), opt.WritePerMinute));
            o.AddPolicy(Mentor, http => PerMinute(UserOrIp(http), opt.MentorPerMinute));
            o.AddPolicy(Solve, http => PerMinute(UserOrIp(http), opt.SolvePerMinute));
        });
    }

    private static string UserOrIp(HttpContext http) =>
        http.User.TryGetUserId()?.ToString() ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static RateLimitPartition<string> PerMinute(string key, int limit) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = limit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        });
}
