using Microsoft.EntityFrameworkCore;
using System.Text;
using System.Text.Json.Serialization;
using EsitEgitim.Api.Auth;
using EsitEgitim.Api.ErrorHandling;
using EsitEgitim.Api.Hubs;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Infrastructure;
using EsitEgitim.Infrastructure.Auth;
using EsitEgitim.Infrastructure.Seed;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

builder.Services.AddInfrastructure(config);

// Enum'lar JSON'da metin olarak gider ("Ortaokul", "Available"...): frontend ve
// yapay zeka servisi için okunur bir sözleşme.
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// Hatalar tutarlı ProblemDetails (RFC 7807) olarak döner
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<AppExceptionHandler>();
builder.Services.AddAppRateLimiting(config);

// ---- JWT kimlik doğrulama ----
var jwtKey = config["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < 32)
    throw new InvalidOperationException("Jwt:Key en az 32 karakter olmalı (appsettings.Development.json veya ortam değişkeni).");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        // Claim adları token'daki gibi kalır: "sub", "name", "role"
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = config["Jwt:Issuer"],
            ValidateAudience = true,
            ValidAudience = config["Jwt:Audience"],
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = AppClaims.Name,
            RoleClaimType = AppClaims.Role
        };
        // SignalR (WebSocket) token'ı sorgu dizesinden gönderir: /hubs/...?access_token=...
        o.Events = new JwtBearerEvents
        {
            OnMessageReceived = ctx =>
            {
                var token = ctx.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                    ctx.Token = token;
                return Task.CompletedTask;
            },
            // Yasaklanan kullanıcının elindeki token da hemen geçersiz olur (yalnızca IsBanned; tek sorgu)
            OnTokenValidated = async ctx =>
            {
                if (ctx.Principal?.TryGetUserId() is not { } id) return;
                var db = ctx.HttpContext.RequestServices.GetRequiredService<EsitEgitim.Infrastructure.Persistence.AppDbContext>();
                if (await db.Users.AnyAsync(u => u.Id == id && u.IsBanned, ctx.HttpContext.RequestAborted))
                    ctx.Fail("Hesap yasaklı.");
            }
        };
    });
builder.Services.AddAuthorizationBuilder()
    .AddPolicy(Policies.ApprovedVolunteer, p => p.AddRequirements(new ApprovedVolunteerRequirement()));
builder.Services.AddScoped<IAuthorizationHandler, ApprovedVolunteerHandler>();

// ---- SignalR: anlık bildirimler ----
builder.Services.AddSignalR(o => o.AddFilter<HubErrorFilter>())
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSingleton<IUserIdProvider, SubClaimUserIdProvider>();
builder.Services.AddSingleton<INotifier, SignalRNotifier>();
builder.Services.Configure<LiveOptions>(config.GetSection(LiveOptions.Section));
builder.Services.AddSingleton<LiveRoomStore>();

// ---- CORS: frontend geliştirme sunucusu ----
var allowedOrigins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(allowedOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials())); // SignalR için gerekli

// ---- Swagger (API sözleşmesi) ----
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "EsitEgitim API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Giriş yaptıktan sonra alınan JWT token'ı girin."
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme
        {
            Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
        }] = Array.Empty<string>()
    });
});

var app = builder.Build();

// Veritabanını migrate et + rol/müfredat/demo verisini yükle
using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync();
}

app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors();
app.UseAuthentication();
app.UseRateLimiter(); // kimlik doğrulamadan sonra: kullanıcı bazlı limitler için
app.UseAuthorization();

app.MapControllers();
app.MapHub<NotificationHub>("/hubs/notifications");
app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();

app.Run();
