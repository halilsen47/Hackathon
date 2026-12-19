using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Auth;

public static class RateLimitPolicies
{
    /// <summary>Kayıt/giriş: IP başına dakikada 10 istek (kaba kuvvet ve spam kayıt koruması).</summary>
    public const string Auth = "auth";

    /// <summary>Soru gönderme: kullanıcı başına dakikada 3 istek (spam soru koruması).</summary>
    public const string Question = "question";

    public static IServiceCollection AddAppRateLimiting(this IServiceCollection services) =>
        services.AddRateLimiter(o =>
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

            o.AddPolicy(Auth, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 10,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0
                }));

            o.AddPolicy(Question, http => RateLimitPartition.GetFixedWindowLimiter(
                http.User.TryGetUserId()?.ToString() ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 3,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0
                }));
        });
}
