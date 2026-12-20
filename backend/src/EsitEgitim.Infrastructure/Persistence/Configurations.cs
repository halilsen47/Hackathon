using EsitEgitim.Core.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EsitEgitim.Infrastructure.Persistence;

internal class AppUserConfiguration : IEntityTypeConfiguration<AppUser>
{
    public void Configure(EntityTypeBuilder<AppUser> b)
    {
        b.Property(x => x.FullName).HasMaxLength(150).IsRequired();
    }
}

internal class StudentProfileConfiguration : IEntityTypeConfiguration<StudentProfile>
{
    public void Configure(EntityTypeBuilder<StudentProfile> b)
    {
        b.HasKey(x => x.UserId);
        b.HasOne(x => x.User).WithOne(u => u.StudentProfile)
            .HasForeignKey<StudentProfile>(x => x.UserId);
        b.Property(x => x.City).HasMaxLength(80);
        b.Property(x => x.Interests).HasMaxLength(1000);
        b.ToTable(t => t.HasCheckConstraint("CK_StudentProfile_Grade", "[Grade] BETWEEN 1 AND 12"));
    }
}

internal class VolunteerProfileConfiguration : IEntityTypeConfiguration<VolunteerProfile>
{
    public void Configure(EntityTypeBuilder<VolunteerProfile> b)
    {
        b.HasKey(x => x.UserId);
        b.HasOne(x => x.User).WithOne(u => u.VolunteerProfile)
            .HasForeignKey<VolunteerProfile>(x => x.UserId);
        b.Property(x => x.University).HasMaxLength(150);
        b.Property(x => x.Department).HasMaxLength(150).IsRequired();
        b.Property(x => x.Occupation).HasMaxLength(150);
        b.Property(x => x.Bio).HasMaxLength(2000);
        b.Property(x => x.ReviewNote).HasMaxLength(1000);
        b.Property(x => x.RowVersion).IsRowVersion();
        // Kuyruk sorgusu: onaylı + müsait eğitmenler
        b.HasIndex(x => new { x.ApprovalStatus, x.Presence });
    }
}

internal class VolunteerExpertiseConfiguration : IEntityTypeConfiguration<VolunteerExpertise>
{
    public void Configure(EntityTypeBuilder<VolunteerExpertise> b)
    {
        b.HasOne(x => x.Volunteer).WithMany(v => v.Expertises).HasForeignKey(x => x.VolunteerId);
        b.HasOne(x => x.Topic).WithMany().HasForeignKey(x => x.TopicCode);
        b.Property(x => x.Subject).HasMaxLength(80);
        b.Property(x => x.MentorshipField).HasMaxLength(150);
        b.HasIndex(x => new { x.Kind, x.Level, x.Subject });
    }
}

internal class AvailabilitySlotConfiguration : IEntityTypeConfiguration<AvailabilitySlot>
{
    public void Configure(EntityTypeBuilder<AvailabilitySlot> b)
    {
        b.HasOne(x => x.Volunteer).WithMany(v => v.AvailabilitySlots).HasForeignKey(x => x.VolunteerId);
        b.HasIndex(x => new { x.VolunteerId, x.DayOfWeek });
        b.ToTable(t => t.HasCheckConstraint("CK_AvailabilitySlot_Range", "[StartTime] < [EndTime]"));
    }
}

internal class CurriculumTopicConfiguration : IEntityTypeConfiguration<CurriculumTopic>
{
    public void Configure(EntityTypeBuilder<CurriculumTopic> b)
    {
        b.HasKey(x => x.Code);
        b.Property(x => x.Code).HasMaxLength(20);
        b.Property(x => x.Subject).HasMaxLength(80).IsRequired();
        b.Property(x => x.Unit).HasMaxLength(150).IsRequired();
        b.Property(x => x.Topic).HasMaxLength(200).IsRequired();
        b.HasIndex(x => new { x.Level, x.Grade, x.Subject });
    }
}

internal class QuestionRequestConfiguration : IEntityTypeConfiguration<QuestionRequest>
{
    public void Configure(EntityTypeBuilder<QuestionRequest> b)
    {
        b.Property(x => x.Text).HasMaxLength(4000).IsRequired();
        b.Property(x => x.SubjectHint).HasMaxLength(64);
        b.HasOne(x => x.Student).WithMany().HasForeignKey(x => x.StudentId);
        b.HasOne(x => x.Topic).WithMany().HasForeignKey(x => x.TopicCode);
        b.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId);
        // "Öğrencinin açık sorusu var mı?" kontrolü
        b.HasIndex(x => new { x.StudentId, x.Status });
    }
}

internal class QuestionImageConfiguration : IEntityTypeConfiguration<QuestionImage>
{
    public void Configure(EntityTypeBuilder<QuestionImage> b)
    {
        b.HasKey(x => x.QuestionRequestId);
        b.HasOne(x => x.QuestionRequest).WithOne()
            .HasForeignKey<QuestionImage>(x => x.QuestionRequestId).OnDelete(DeleteBehavior.Cascade);
        b.Property(x => x.Data).IsRequired();
        b.Property(x => x.ContentType).HasMaxLength(32).IsRequired();
    }
}

internal class QuestionOfferConfiguration : IEntityTypeConfiguration<QuestionOffer>
{
    public void Configure(EntityTypeBuilder<QuestionOffer> b)
    {
        b.HasOne(x => x.QuestionRequest).WithMany(q => q.Offers)
            .HasForeignKey(x => x.QuestionRequestId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Volunteer).WithMany().HasForeignKey(x => x.VolunteerId);
        b.HasIndex(x => new { x.QuestionRequestId, x.Rank }).IsUnique();
        // Zaman aşımı taraması
        b.HasIndex(x => new { x.Status, x.ExpiresAt });
        b.HasIndex(x => new { x.VolunteerId, x.Status });
    }
}

internal class SessionConfiguration : IEntityTypeConfiguration<Session>
{
    public void Configure(EntityTypeBuilder<Session> b)
    {
        b.Property(x => x.Title).HasMaxLength(200).IsRequired();
        b.Property(x => x.Description).HasMaxLength(2000);
        b.Property(x => x.MeetingUrl).HasMaxLength(500);
        b.HasOne(x => x.Volunteer).WithMany().HasForeignKey(x => x.VolunteerId);
        b.HasOne(x => x.Topic).WithMany().HasForeignKey(x => x.TopicCode);
        b.HasIndex(x => new { x.Type, x.Status, x.StartsAt });
        b.HasIndex(x => new { x.VolunteerId, x.StartsAt });
        b.ToTable(t =>
        {
            t.HasCheckConstraint("CK_Session_Range", "[StartsAt] < [EndsAt]");
            t.HasCheckConstraint("CK_Session_Capacity", "[Capacity] >= 1");
        });
    }
}

internal class SessionParticipantConfiguration : IEntityTypeConfiguration<SessionParticipant>
{
    public void Configure(EntityTypeBuilder<SessionParticipant> b)
    {
        b.HasKey(x => new { x.SessionId, x.StudentId });
        b.HasOne(x => x.Session).WithMany(s => s.Participants)
            .HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Student).WithMany().HasForeignKey(x => x.StudentId);
    }
}

internal class PrivateRequestConfiguration : IEntityTypeConfiguration<PrivateRequest>
{
    public void Configure(EntityTypeBuilder<PrivateRequest> b)
    {
        b.Property(x => x.Message).HasMaxLength(2000).IsRequired();
        b.HasOne(x => x.Student).WithMany().HasForeignKey(x => x.StudentId);
        b.HasOne(x => x.Volunteer).WithMany().HasForeignKey(x => x.VolunteerId);
        b.HasOne(x => x.Topic).WithMany().HasForeignKey(x => x.TopicCode);
        b.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId);
        // Spam / yığılma limitleri: öğrencinin ve eğitmenin bekleyen talepleri
        b.HasIndex(x => new { x.StudentId, x.Status });
        b.HasIndex(x => new { x.VolunteerId, x.Status });
    }
}

internal class PrivateRequestProposalConfiguration : IEntityTypeConfiguration<PrivateRequestProposal>
{
    public void Configure(EntityTypeBuilder<PrivateRequestProposal> b)
    {
        b.Property(x => x.Note).HasMaxLength(500);
        b.HasOne(x => x.PrivateRequest).WithMany(r => r.Proposals)
            .HasForeignKey(x => x.PrivateRequestId).OnDelete(DeleteBehavior.Cascade);
        b.ToTable(t => t.HasCheckConstraint("CK_Proposal_Range", "[StartsAt] < [EndsAt]"));
    }
}

internal class RatingConfiguration : IEntityTypeConfiguration<Rating>
{
    public void Configure(EntityTypeBuilder<Rating> b)
    {
        b.Property(x => x.Comment).HasMaxLength(1000);
        b.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Rater).WithMany().HasForeignKey(x => x.RaterId);
        b.HasOne(x => x.Ratee).WithMany().HasForeignKey(x => x.RateeId);
        // Aynı oturumda aynı kişiyi bir kez puanlama
        b.HasIndex(x => new { x.SessionId, x.RaterId, x.RateeId }).IsUnique();
        b.HasIndex(x => x.RateeId);
        b.ToTable(t => t.HasCheckConstraint("CK_Rating_Score", "[Score] BETWEEN 1 AND 5"));
    }
}

internal class ComplaintConfiguration : IEntityTypeConfiguration<Complaint>
{
    public void Configure(EntityTypeBuilder<Complaint> b)
    {
        b.Property(x => x.Reason).HasMaxLength(150).IsRequired();
        b.Property(x => x.Description).HasMaxLength(2000);
        b.Property(x => x.AdminNote).HasMaxLength(1000);
        b.HasOne(x => x.Reporter).WithMany().HasForeignKey(x => x.ReporterId);
        b.HasOne(x => x.ReportedUser).WithMany().HasForeignKey(x => x.ReportedUserId);
        b.HasOne(x => x.Session).WithMany().HasForeignKey(x => x.SessionId);
        b.HasIndex(x => new { x.Status, x.CreatedAt });
        b.HasIndex(x => x.ReportedUserId);
    }
}

internal class DonationNeedConfiguration : IEntityTypeConfiguration<DonationNeed>
{
    public void Configure(EntityTypeBuilder<DonationNeed> b)
    {
        b.Property(x => x.Title).HasMaxLength(200).IsRequired();
        b.Property(x => x.Description).HasMaxLength(2000);
        b.HasOne(x => x.Student).WithMany().HasForeignKey(x => x.StudentId);
        b.HasIndex(x => new { x.Status, x.Category });
        b.ToTable(t => t.HasCheckConstraint("CK_DonationNeed_Quantity", "[Quantity] >= 1"));
    }
}

internal class DonationPledgeConfiguration : IEntityTypeConfiguration<DonationPledge>
{
    public void Configure(EntityTypeBuilder<DonationPledge> b)
    {
        b.Property(x => x.Note).HasMaxLength(500);
        b.HasOne(x => x.Need).WithMany(n => n.Pledges)
            .HasForeignKey(x => x.NeedId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(x => x.Donor).WithMany().HasForeignKey(x => x.DonorId);
        b.ToTable(t => t.HasCheckConstraint("CK_DonationPledge_Quantity", "[Quantity] >= 1"));
    }
}
