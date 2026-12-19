using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Kayıt ve giriş. IP başına dakikada sınırlı istek kabul edilir.</summary>
[ApiController]
[Route("api/auth")]
[EnableRateLimiting(RateLimitPolicies.Auth)]
public class AuthController(IAuthService auth) : ControllerBase
{
    /// <summary>Öğrenci kaydı. Kayıt sonrası doğrudan giriş yapılmış token döner.</summary>
    [HttpPost("register/student")]
    public Task<AuthResponse> RegisterStudent(RegisterStudentRequest request, CancellationToken ct) =>
        auth.RegisterStudentAsync(request, ct);

    /// <summary>
    /// Gönüllü kaydı. Hesap "Pending" durumunda açılır; admin onaylayana kadar
    /// gönüllü kuyruğa giremez ve öğrenci aramalarında görünmez.
    /// </summary>
    [HttpPost("register/volunteer")]
    public Task<AuthResponse> RegisterVolunteer(RegisterVolunteerRequest request, CancellationToken ct) =>
        auth.RegisterVolunteerAsync(request, ct);

    /// <summary>Bağışçı kaydı.</summary>
    [HttpPost("register/donor")]
    public Task<AuthResponse> RegisterDonor(RegisterDonorRequest request, CancellationToken ct) =>
        auth.RegisterDonorAsync(request, ct);

    [HttpPost("login")]
    public Task<AuthResponse> Login(LoginRequest request, CancellationToken ct) =>
        auth.LoginAsync(request, ct);

    /// <summary>Oturumdaki kullanıcı; gönüllüler için güncel onay durumu dahil.</summary>
    [Authorize]
    [DisableRateLimiting]
    [HttpGet("me")]
    public Task<CurrentUserDto> Me(CancellationToken ct) =>
        auth.GetCurrentUserAsync(User.GetUserId(), ct);
}
