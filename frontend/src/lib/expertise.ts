import type { AvailabilityInput, ExpertiseInput } from "../api/types";

export const emptyExpertise = (): ExpertiseInput => ({ kind: "Curriculum", level: "Ortaokul", subject: "" });
export const emptyAvailability = (): AvailabilityInput => ({ dayOfWeek: "Saturday", startTime: "19:00", endTime: "21:00" });

/** Gönderirken boş isteğe bağlı alanları temizler; türe ait olmayan alanları atar. */
export function cleanExpertises(list: ExpertiseInput[]): ExpertiseInput[] {
  return list.map((e) => e.kind === "Curriculum"
    ? { kind: e.kind, level: e.level, subject: e.subject || undefined, topicCode: e.topicCode || undefined }
    : { kind: e.kind, mentorshipField: e.mentorshipField?.trim() || undefined });
}
