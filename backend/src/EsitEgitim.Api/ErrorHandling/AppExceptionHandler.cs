using EsitEgitim.Core.Application.Common;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Api.ErrorHandling;

/// <summary>Tüm hataları tutarlı ProblemDetails cevabına çevirir.</summary>
public class AppExceptionHandler(IProblemDetailsService problemDetails, ILogger<AppExceptionHandler> logger)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        var (status, title, detail, errors) = ex switch
        {
            AppException a => (a.StatusCode, a.Title, a.Detail, a.Errors),
            DbUpdateConcurrencyException => (409,
                "Kayıt bu sırada başka bir işlem tarafından değiştirildi. Lütfen tekrar deneyin.",
                (string?)null, (IDictionary<string, string[]>?)null),
            _ => (500, "Beklenmeyen bir hata oluştu.", null, null)
        };

        if (status >= 500)
            logger.LogError(ex, "İşlenmeyen hata: {Path}", http.Request.Path);

        ProblemDetails pd = errors is null
            ? new ProblemDetails()
            : new ValidationProblemDetails(errors);
        pd.Status = status;
        pd.Title = title;
        pd.Detail = detail;

        http.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            ProblemDetails = pd,
            Exception = ex
        });
    }
}
