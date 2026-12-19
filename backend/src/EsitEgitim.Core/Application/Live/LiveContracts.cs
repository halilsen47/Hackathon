namespace EsitEgitim.Core.Application.Live;

/// <summary>Kullanıcının canlı oturum odasına girme hakkı (veritabanından doğrulanmış).</summary>
public record RoomAccess(
    Guid SessionId,
    string Title,
    bool IsVolunteer,
    Guid VolunteerId,
    bool CaptionsEnabled);

public interface ILiveSessionService
{
    /// <summary>
    /// Oturum canlıysa ve kullanıcı oturumun eğitmeni veya katılımcısıysa erişim bilgisini döner.
    /// Aksi halde 404 (üye değil) veya 409 (oturum canlı değil).
    /// </summary>
    Task<RoomAccess> GetRoomAccessAsync(Guid sessionId, Guid userId, CancellationToken ct);
}
