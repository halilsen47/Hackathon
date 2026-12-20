using EsitEgitim.Core.Application.Admin;
using EsitEgitim.Core.Application.Ai;
using EsitEgitim.Core.Application.Auth;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Application.Lessons;
using EsitEgitim.Core.Application.Live;
using EsitEgitim.Core.Application.Ratings;
using EsitEgitim.Core.Application.Complaints;
using EsitEgitim.Core.Application.Donations;
using EsitEgitim.Core.Application.Mentor;
using EsitEgitim.Core.Application.Solver;
using EsitEgitim.Core.Application.PrivateRequests;
using EsitEgitim.Infrastructure.Complaints;
using EsitEgitim.Infrastructure.Donations;
using EsitEgitim.Infrastructure.PrivateRequests;
using EsitEgitim.Infrastructure.Ai;
using EsitEgitim.Infrastructure.Mentor;
using EsitEgitim.Infrastructure.Solver;
using EsitEgitim.Infrastructure.Lessons;
using EsitEgitim.Infrastructure.Live;
using EsitEgitim.Infrastructure.Ratings;
using EsitEgitim.Infrastructure.Questions;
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

        // Anlık soru kuyruğu
        services.Configure<QueueOptions>(config.GetSection(QueueOptions.Section));
        services.AddSingleton<QuestionLocks>();
        services.AddScoped<IQuestionService, QuestionService>();
        services.AddHostedService<OfferTimeoutWorker>();

        // Canlı oturum odası, açık dersler, puanlama
        services.AddScoped<ILiveSessionService, LiveSessionService>();
        services.AddScoped<ILessonService, LessonService>();
        services.AddScoped<IRatingService, RatingService>();
        services.AddScoped<IMentorService, MentorService>();
        services.AddScoped<ISolverService, SolverService>();
        services.AddScoped<IComplaintService, ComplaintService>();
        services.AddScoped<IPrivateRequestService, PrivateRequestService>();
        services.AddScoped<IDonationService, DonationService>();

        // Yapay zeka: "Mock" (varsayılan) veya "Http" (docs/ai-contract.md)
        var ai = config.GetSection(AiOptions.Section).Get<AiOptions>() ?? new AiOptions();
        services.Configure<AiOptions>(config.GetSection(AiOptions.Section));
        services.AddScoped<MockAiClient>();
        if (ai.Mode.Equals("Http", StringComparison.OrdinalIgnoreCase))
        {
            services.AddHttpClient<HttpAiClient>(c =>
            {
                c.BaseAddress = new Uri(ai.BaseUrl.TrimEnd('/') + "/");
                // Asıl süreler çağrı başına (AiOptions.*TimeoutSeconds); bu yalnızca üst sınır
                c.Timeout = TimeSpan.FromSeconds(new[] { ai.TimeoutSeconds, ai.MentorTimeoutSeconds, ai.SolveTimeoutSeconds }.Max() + 5);
            });
            services.AddScoped<IAiClient>(sp => sp.GetRequiredService<HttpAiClient>());
        }
        else
        {
            services.AddScoped<IAiClient>(sp => sp.GetRequiredService<MockAiClient>());
        }

        services.Configure<SeedOptions>(config.GetSection(SeedOptions.Section));
        services.AddScoped<DbSeeder>();

        return services;
    }
}
