using EsitEgitim.Core.Domain.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<StudentProfile> StudentProfiles => Set<StudentProfile>();
    public DbSet<VolunteerProfile> VolunteerProfiles => Set<VolunteerProfile>();
    public DbSet<VolunteerExpertise> VolunteerExpertises => Set<VolunteerExpertise>();
    public DbSet<AvailabilitySlot> AvailabilitySlots => Set<AvailabilitySlot>();
    public DbSet<CurriculumTopic> CurriculumTopics => Set<CurriculumTopic>();
    public DbSet<QuestionRequest> QuestionRequests => Set<QuestionRequest>();
    public DbSet<QuestionOffer> QuestionOffers => Set<QuestionOffer>();
    public DbSet<QuestionImage> QuestionImages => Set<QuestionImage>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<SessionParticipant> SessionParticipants => Set<SessionParticipant>();
    public DbSet<PrivateRequest> PrivateRequests => Set<PrivateRequest>();
    public DbSet<PrivateRequestProposal> PrivateRequestProposals => Set<PrivateRequestProposal>();
    public DbSet<Rating> Ratings => Set<Rating>();
    public DbSet<Complaint> Complaints => Set<Complaint>();
    public DbSet<DonationNeed> DonationNeeds => Set<DonationNeed>();
    public DbSet<DonationPledge> DonationPledges => Set<DonationPledge>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // SQL Server "multiple cascade paths" hatasını önlemek için kullanıcıya
        // bağlı domain ilişkilerinde silme kısıtlanır. Kullanıcılar silinmez,
        // moderasyonda IsBanned ile devre dışı bırakılır.
        // Domain entity'lerinin Guid Id'leri uygulamada üretilir (Guid.NewGuid()).
        // ValueGeneratedNever olmadan EF Core, takip edilen bir üst kaydın
        // koleksiyonuna eklenen yeni kayıtları "mevcut" sanıp INSERT yerine
        // UPDATE gönderir ve DbUpdateConcurrencyException fırlatır.
        foreach (var entity in builder.Model.GetEntityTypes()
                     .Where(e => e.ClrType.Namespace == typeof(AppUser).Namespace && e.ClrType != typeof(AppUser)))
        {
            var key = entity.FindPrimaryKey();
            if (key is { Properties: [{ Name: "Id", ClrType: var t } keyProp] } && t == typeof(Guid))
                keyProp.ValueGenerated = Microsoft.EntityFrameworkCore.Metadata.ValueGenerated.Never;
        }

        var cascadeAllowed = new[] { typeof(StudentProfile), typeof(VolunteerProfile) };
        foreach (var fk in builder.Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()))
        {
            var dependent = fk.DeclaringEntityType.ClrType;
            if (fk.PrincipalEntityType.ClrType == typeof(AppUser)
                && dependent.Namespace == typeof(AppUser).Namespace
                && !cascadeAllowed.Contains(dependent))
            {
                fk.DeleteBehavior = DeleteBehavior.Restrict;
            }
        }
    }
}
