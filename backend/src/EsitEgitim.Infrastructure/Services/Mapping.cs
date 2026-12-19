using EsitEgitim.Core.Application.Students;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Services;

/// <summary>Entity → DTO dönüşümleri.</summary>
internal static class Mapping
{
    /// <summary>Gönüllü profilini DTO'ya çevirmek için gereken ilişkileri yükler.</summary>
    public static IQueryable<VolunteerProfile> WithDetails(this IQueryable<VolunteerProfile> q) =>
        q.Include(v => v.User)
         .Include(v => v.Expertises).ThenInclude(e => e.Topic)
         .Include(v => v.AvailabilitySlots)
         .AsSplitQuery();

    public static VolunteerProfileDto ToProfileDto(this VolunteerProfile v) => new(
        v.UserId, v.User.FullName, v.User.Email ?? string.Empty, v.User.CreatedAt,
        v.University, v.Department, v.Occupation, v.Bio,
        v.ApprovalStatus, v.ReviewedAt, v.ReviewNote,
        v.Presence, Math.Round(v.RatingAverage, 2), v.RatingCount,
        v.Expertises.ToDtos(), v.AvailabilitySlots.ToDtos());

    public static VolunteerPublicDto ToPublicDto(this VolunteerProfile v) => new(
        v.UserId, v.User.FullName, v.University, v.Department, v.Occupation, v.Bio,
        v.Presence, Math.Round(v.RatingAverage, 2), v.RatingCount,
        v.Expertises.ToDtos(), v.AvailabilitySlots.ToDtos());

    public static StudentProfileDto ToDto(this StudentProfile s) => new(
        s.UserId, s.User.FullName, s.User.Email ?? string.Empty,
        s.Level, s.Grade, s.City, s.Interests, s.NeedsCaptions);

    private static List<ExpertiseDto> ToDtos(this IEnumerable<VolunteerExpertise> items) => items
        .OrderBy(e => e.Kind).ThenBy(e => e.Level).ThenBy(e => e.Subject).ThenBy(e => e.MentorshipField)
        .Select(e => new ExpertiseDto(e.Id, e.Kind, e.Level, e.Subject, e.TopicCode, e.Topic?.Topic, e.MentorshipField))
        .ToList();

    private static List<AvailabilityDto> ToDtos(this IEnumerable<AvailabilitySlot> slots) => slots
        .OrderBy(s => ((int)s.DayOfWeek + 6) % 7) // Pazartesi ilk
        .ThenBy(s => s.StartTime)
        .Select(s => new AvailabilityDto(s.DayOfWeek, s.StartTime.ToString("HH:mm"), s.EndTime.ToString("HH:mm")))
        .ToList();
}
