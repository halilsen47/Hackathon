namespace EsitEgitim.Core.Domain;

/// <summary>Sistemdeki rol adları (ASP.NET Identity rolleri).</summary>
public static class Roles
{
    public const string Student = "Student";
    public const string Volunteer = "Volunteer";
    public const string Donor = "Donor";
    public const string Admin = "Admin";

    public static readonly string[] All = [Student, Volunteer, Donor, Admin];
}
