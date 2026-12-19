using Microsoft.AspNetCore.SignalR;

namespace EsitEgitim.Api.Hubs;

/// <summary>
/// Kullanıcıya dönen bilinçli hatalar (HubException: "izniniz yok", "canlı değil"...) loglanmaz;
/// beklenmeyen hatalar burada loglanır ve istemciye genel bir mesaj gider.
/// (SignalR'ın kendi DefaultHubDispatcher hata logu appsettings'te kapalı.)
/// </summary>
public class HubErrorFilter(ILogger<HubErrorFilter> logger) : IHubFilter
{
    public async ValueTask<object?> InvokeMethodAsync(
        HubInvocationContext context, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        try
        {
            return await next(context);
        }
        catch (HubException)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Hub metodu hata verdi: {Method}", context.HubMethodName);
            throw new HubException("Beklenmeyen bir hata oluştu.");
        }
    }
}
