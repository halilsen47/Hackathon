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
  Available: "Müsait", Busy: "Meşgul", Offline: "Çevrimdışı",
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
