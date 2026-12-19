using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Domain.Entities;

/// <summary>Oturum sonunda çift yönlü değerlendirme (öğrenci↔eğitmen).</summary>
public class Rating
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SessionId { get; set; }
    public Session Session { get; set; } = null!;

    public Guid RaterId { get; set; }
    public AppUser Rater { get; set; } = null!;

    public Guid RateeId { get; set; }
    public AppUser Ratee { get; set; } = null!;

    /// <summary>1-5.</summary>
    public int Score { get; set; }
    public string? Comment { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Admin paneline düşen şikayet kaydı.</summary>
public class Complaint
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ReporterId { get; set; }
    public AppUser Reporter { get; set; } = null!;

    public Guid ReportedUserId { get; set; }
    public AppUser ReportedUser { get; set; } = null!;

    public Guid? SessionId { get; set; }
    public Session? Session { get; set; }

    public string Reason { get; set; } = string.Empty;
    public string? Description { get; set; }

    public ComplaintStatus Status { get; set; } = ComplaintStatus.Open;
    public string? AdminNote { get; set; }
    public Guid? ResolvedById { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Öğrencinin listelediği eğitim ihtiyacı (kitap, materyal, maddi destek).</summary>
public class DonationNeed
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StudentId { get; set; }
    public AppUser Student { get; set; } = null!;

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public NeedCategory Category { get; set; }
    public int Quantity { get; set; } = 1;

    public DonationNeedStatus Status { get; set; } = DonationNeedStatus.Open;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public List<DonationPledge> Pledges { get; set; } = [];
}

/// <summary>Bağışçının bir ihtiyacı (tamamen veya kısmen) karşılama taahhüdü.</summary>
public class DonationPledge
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid NeedId { get; set; }
    public DonationNeed Need { get; set; } = null!;

    public Guid DonorId { get; set; }
    public AppUser Donor { get; set; } = null!;

    public int Quantity { get; set; } = 1;
    public string? Note { get; set; }
    public PledgeStatus Status { get; set; } = PledgeStatus.Pledged;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
