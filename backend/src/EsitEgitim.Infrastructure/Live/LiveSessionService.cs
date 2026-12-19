using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Live;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Live;

public class LiveSessionService(AppDbContext db) : ILiveSessionService
{
    public async Task<ActiveSessionDto?> GetActiveAsync(Guid userId, CancellationToken ct) =>
        await db.Sessions.AsNoTracking()
            .Where(s => s.Status == SessionStatus.Live
                        && (s.VolunteerId == userId || s.Participants.Any(p => p.StudentId == userId)))
            .OrderByDescending(s => s.StartsAt)
            .Select(s => new ActiveSessionDto(
                s.Id, s.Type, s.Title, s.MeetingUrl, s.CaptionsEnabled, s.StartsAt,
                s.VolunteerId == userId,
                db.QuestionRequests.Where(q => q.SessionId == s.Id).Select(q => (Guid?)q.Id).FirstOrDefault()))
            .FirstOrDefaultAsync(ct);

    public async Task<RoomAccess> GetRoomAccessAsync(Guid sessionId, Guid userId, CancellationToken ct)
    {
        var s = await db.Sessions.AsNoTracking()
            .Where(x => x.Id == sessionId)
            .Select(x => new
            {
                x.Id, x.Title, x.Status, x.VolunteerId, x.CaptionsEnabled,
                IsParticipant = x.Participants.Any(p => p.StudentId == userId)
            })
            .FirstOrDefaultAsync(ct);

        if (s is null || (s.VolunteerId != userId && !s.IsParticipant))
            throw AppException.NotFound("Oturum");
        if (s.Status != SessionStatus.Live)
            throw AppException.Conflict("Oturum şu an canlı değil.");

        return new RoomAccess(s.Id, s.Title, s.VolunteerId == userId, s.VolunteerId, s.CaptionsEnabled);
    }
}
