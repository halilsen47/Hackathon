using System.Security.Claims;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Auth;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Api.Auth;

public static class Policies
{
    /// <summary>
    /// Yalnızca admin onaylı (ve yasaklı olmayan) gönüllüler. Durum her istekte
    /// veritabanından okunur; böylece onay/askıya alma token yenilenmeden etkili olur.
    /// </summary>
    public const string ApprovedVolunteer = "ApprovedVolunteer";
}

public static class ClaimsPrincipalExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        user.TryGetUserId() ?? throw new InvalidOperationException("Token'da kullanıcı kimliği yok.");

    public static Guid? TryGetUserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(AppClaims.UserId), out var id) ? id : null;
}

public class ApprovedVolunteerRequirement : IAuthorizationRequirement;

public class ApprovedVolunteerHandler(AppDbContext db) : AuthorizationHandler<ApprovedVolunteerRequirement>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context, ApprovedVolunteerRequirement requirement)
    {
        if (!context.User.IsInRole(Roles.Volunteer) || context.User.TryGetUserId() is not { } id)
            return;

        var approved = await db.VolunteerProfiles.AnyAsync(v => v.UserId == id
            && v.ApprovalStatus == VolunteerApprovalStatus.Approved
            && !v.User.IsBanned);
        if (approved)
            context.Succeed(requirement);
    }
}
