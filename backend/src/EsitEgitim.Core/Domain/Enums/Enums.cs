namespace EsitEgitim.Core.Domain.Enums;

/// <summary>Öğrenim kademesi.</summary>
public enum EducationLevel
{
    Ilkokul = 1,
    Ortaokul = 2,
    Lise = 3
}

/// <summary>Gönüllü kaydının admin onay durumu.</summary>
public enum VolunteerApprovalStatus
{
    Pending = 0,
    Approved = 1,
    Rejected = 2,
    Suspended = 3
}

/// <summary>Gönüllünün anlık soru kuyruğu için o anki durumu.</summary>
public enum PresenceStatus
{
    Offline = 0,
    Available = 1,
    Busy = 2
}

/// <summary>Gönüllünün destek verdiği alan türü.</summary>
public enum ExpertiseKind
{
    /// <summary>MEB müfredatındaki bir ders/konu.</summary>
    Curriculum = 0,
    /// <summary>Kariyer / bölüm mentorluğu.</summary>
    Mentorship = 1
}

/// <summary>Anlık soru talebinin yaşam döngüsü.</summary>
public enum QuestionStatus
{
    Created = 0,
    Analyzing = 1,
    Matching = 2,
    Offered = 3,
    InSession = 4,
    Completed = 5,
    NoVolunteer = 6,
    Cancelled = 7
}

/// <summary>Bir anlık soru talebinin tek bir eğitmene teklif edilmesinin sonucu.</summary>
public enum OfferStatus
{
    Pending = 0,
    Accepted = 1,
    Rejected = 2,
    TimedOut = 3,
    Skipped = 4
}

public enum SessionType
{
    /// <summary>Anlık soru çözümü.</summary>
    Instant = 0,
    /// <summary>Birebir özel konu anlatımı / mentorluk (rezervasyonlu).</summary>
    Private = 1,
    /// <summary>Toplu açık ders.</summary>
    OpenLesson = 2
}

public enum SessionStatus
{
    Scheduled = 0,
    Live = 1,
    Completed = 2,
    Cancelled = 3
}

/// <summary>Birebir talep (karşı teklif mekanizmalı) durumu.</summary>
public enum PrivateRequestStatus
{
    /// <summary>Sıra eğitmende: öğrencinin son önerisine yanıt bekleniyor.</summary>
    AwaitingVolunteer = 0,
    /// <summary>Sıra öğrencide: eğitmenin karşı teklifine yanıt bekleniyor.</summary>
    AwaitingStudent = 1,
    Accepted = 2,
    Rejected = 3,
    Cancelled = 4,
    Expired = 5
}

public enum ProposalParty
{
    Student = 0,
    Volunteer = 1
}

public enum ComplaintStatus
{
    Open = 0,
    UnderReview = 1,
    Resolved = 2,
    Dismissed = 3
}

public enum NeedCategory
{
    Book = 0,
    Stationery = 1,
    Device = 2,
    Financial = 3,
    Other = 4
}

public enum DonationNeedStatus
{
    Open = 0,
    PartiallyMet = 1,
    Met = 2,
    Closed = 3
}

public enum PledgeStatus
{
    Pledged = 0,
    Delivered = 1,
    Cancelled = 2
}
