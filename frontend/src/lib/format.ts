import type {
  ComplaintReason, ComplaintStatus, DonationNeedStatus, NeedCategory, PledgeStatus, PrivateRequestStatus,
  SessionStatus, SessionType,
} from "../api/types";
import { parseUtc } from "../api/http";
import type {
  DayOfWeek, EducationLevel, PresenceStatus, QuestionStatus, Role, VolunteerApprovalStatus,
} from "../api/types";

export const LEVELS: EducationLevel[] = ["Ilkokul", "Ortaokul", "Lise"];

export const levelLabel: Record<EducationLevel, string> = {
  Ilkokul: "İlkokul",
  Ortaokul: "Ortaokul",
  Lise: "Lise",
};

/** İlkokul 1-4, Ortaokul 5-8, Lise 9-12. sınıf (frontend-guide §3). */
export const gradesFor = (level: EducationLevel): number[] =>
  ({ Ilkokul: [1, 2, 3, 4], Ortaokul: [5, 6, 7, 8], Lise: [9, 10, 11, 12] })[level];

export const DAYS: DayOfWeek[] = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];
export const dayLabel: Record<DayOfWeek, string> = {
  Monday: "Pazartesi", Tuesday: "Salı", Wednesday: "Çarşamba", Thursday: "Perşembe",
  Friday: "Cuma", Saturday: "Cumartesi", Sunday: "Pazar",
};

export const roleLabel: Record<Role, string> = {
  Student: "Öğrenci", Volunteer: "Gönüllü", Donor: "Bağışçı", Admin: "Yönetici",
};

export const presenceLabel: Record<PresenceStatus, string> = {
  Available: "Müsait", Busy: "Oturumda", Offline: "Çevrimdışı",
};

export const approvalLabel: Record<VolunteerApprovalStatus, string> = {
  Pending: "Onay bekliyor", Approved: "Onaylı", Rejected: "Reddedildi", Suspended: "Askıda",
};

export const questionStatusLabel: Record<QuestionStatus, string> = {
  Created: "Alındı", Analyzing: "Analiz ediliyor", Matching: "Eğitmen aranıyor",
  Offered: "Eğitmen aranıyor", InSession: "Görüşmede", Completed: "Tamamlandı",
  NoVolunteer: "Uygun eğitmen yok", Cancelled: "İptal edildi",
};

export function formatDateTime(value: string): string {
  return parseUtc(value).toLocaleString("tr-TR", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function formatTime(value: string): string {
  return parseUtc(value).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export const difficultyLabel = (d: number | null) =>
  d == null ? null : ["", "Çok kolay", "Kolay", "Orta", "Zor", "Çok zor"][d] ?? `${d}/5`;

// ---------- Durum etiketleri (frontend-guide §8.2)

export type Tone = "neutral" | "brand" | "amber" | "rose" | "sky" | "green";

export const sessionStatusLabel: Record<SessionStatus, [string, Tone]> = {
  Scheduled: ["Planlandı", "sky"], Live: ["Canlı", "rose"], Completed: ["Bitti", "neutral"], Cancelled: ["İptal edildi", "neutral"],
};
export const sessionTypeLabel: Record<SessionType, string> = {
  Instant: "Anlık soru", Private: "Birebir randevu", OpenLesson: "Açık ders",
};
export const requestStatusLabel: Record<PrivateRequestStatus, [string, Tone]> = {
  AwaitingVolunteer: ["Gönüllünün yanıtı bekleniyor", "amber"],
  AwaitingStudent: ["Öğrencinin yanıtı bekleniyor", "amber"],
  Accepted: ["Randevu oluştu", "green"],
  Rejected: ["Reddedildi", "rose"],
  Cancelled: ["İptal edildi", "neutral"],
  Expired: ["Süresi doldu", "neutral"],
};
export const complaintStatusLabel: Record<ComplaintStatus, [string, Tone]> = {
  Open: ["Alındı", "amber"], UnderReview: ["İnceleniyor", "sky"], Resolved: ["Sonuçlandı", "green"], Dismissed: ["Kapatıldı", "neutral"],
};
export const complaintReasonLabel: Record<ComplaintReason, string> = {
  InappropriateLanguage: "Uygunsuz dil veya davranış",
  Harassment: "Taciz / rahatsız edici istek",
  PersonalInfo: "Kişisel bilgi veya iletişim bilgisi istedi",
  NoShow: "Oturuma gelmedi",
  Spam: "Reklam / alakasız içerik",
  Other: "Diğer",
};
export const COMPLAINT_REASONS = Object.keys(complaintReasonLabel) as ComplaintReason[];
export const needCategoryLabel: Record<NeedCategory, [string, string]> = {
  Book: ["Kitap", "📚"], Stationery: ["Kırtasiye", "✏️"], Device: ["Cihaz", "💻"], Financial: ["Maddi destek", "🤝"], Other: ["Diğer", "📦"],
};
export const NEED_CATEGORIES = Object.keys(needCategoryLabel) as NeedCategory[];
export const needStatusLabel: Record<DonationNeedStatus, [string, Tone]> = {
  Open: ["Destek bekliyor", "amber"], PartiallyMet: ["Kısmen karşılandı", "sky"], Met: ["Karşılandı", "green"], Closed: ["Kapatıldı", "neutral"],
};
export const pledgeStatusLabel: Record<PledgeStatus, [string, Tone]> = {
  Pledged: ["Söz verildi", "amber"], Delivered: ["Teslim edildi", "green"], Cancelled: ["İptal edildi", "neutral"],
};

/** "19 Aralık Cumartesi 19:00" gibi kısa yerel gösterim. */
export function formatSlot(value: string): string {
  return parseUtc(value).toLocaleString("tr-TR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** "45 dk" — iki UTC zaman arasındaki süre. */
export function durationLabel(start: string, end: string): string {
  const m = Math.round((parseUtc(end).getTime() - parseUtc(start).getTime()) / 60000);
  return m >= 60 && m % 60 === 0 ? `${m / 60} sa` : m > 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m} dk`;
}

/** <input type="datetime-local"> değeri (yerel saat) ↔ UTC ISO. */
export function localInputToUtc(local: string): string {
  return new Date(local).toISOString();
}
export function utcToLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** Şu andan dk sonrası, 5 dakikaya yuvarlanmış (form varsayılanı). */
export function defaultSlot(minutesFromNow: number): string {
  const d = new Date(Date.now() + minutesFromNow * 60000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return utcToLocalInput(d);
}

export function minutesUntil(value: string): number {
  return (parseUtc(value).getTime() - Date.now()) / 60000;
}
