using EsitEgitim.Core.Application.Questions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace EsitEgitim.Infrastructure.Questions;

/// <summary>5 saniyede bir süresi dolan çağrıları kapatıp soruyu sıradaki eğitmene aktarır.</summary>
public class OfferTimeoutWorker(IServiceScopeFactory scopes, ILogger<OfferTimeoutWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                var count = await scope.ServiceProvider.GetRequiredService<IQuestionService>()
                    .ExpireOffersAsync(stoppingToken);
                if (count > 0)
                    logger.LogInformation("{Count} çağrının süresi doldu; sıradaki eğitmenlere aktarıldı.", count);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(ex, "Çağrı zaman aşımı kontrolü başarısız.");
            }
        }
    }
}
