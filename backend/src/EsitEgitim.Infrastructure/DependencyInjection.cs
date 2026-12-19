using EsitEgitim.Core.Application.Admin;
using EsitEgitim.Core.Application.Auth;
using EsitEgitim.Core.Application.Students;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Infrastructure.Auth;
using EsitEgitim.Infrastructure.Persistence;
using EsitEgitim.Infrastructure.Services;
using EsitEgitim.Infrastructure.Seed;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace EsitEgitim.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<AppDbContext>(o =>
            o.UseSqlServer(config.GetConnectionString("Default")
                ?? throw new InvalidOperationException("ConnectionStrings:Default tanımlı değil.")));

        services.AddIdentityCore<AppUser>(o =>
            {
                o.User.RequireUniqueEmail = true;
                o.Password.RequiredLength = 8;
                o.Password.RequireNonAlphanumeric = false;
                // Kaba kuvvet koruması: 5 hatalı denemede 5 dk kilit
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
                o.Lockout.AllowedForNewUsers = true;
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.Configure<JwtOptions>(config.GetSection(JwtOptions.Section));
        services.AddSingleton<JwtTokenService>();

        services.AddScoped<ProfileRules>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IStudentService, StudentService>();
        services.AddScoped<IVolunteerService, VolunteerService>();
        services.AddScoped<IVolunteerReviewService, VolunteerReviewService>();

        services.Configure<SeedOptions>(config.GetSection(SeedOptions.Section));
        services.AddScoped<DbSeeder>();

        return services;
    }
}
