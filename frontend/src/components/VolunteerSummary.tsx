import type { Availability, Expertise, VolunteerReview } from "../api/types";
import { DAYS, dayLabel, formatDateTime, levelLabel, sessionTypeLabel } from "../lib/format";
import { Badge, StarRating } from "./ui";

export function ExpertiseBadges({ items }: { items: Expertise[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((e) => (
        <Badge key={e.id} tone={e.kind === "Mentorship" ? "sky" : "brand"}>
          {e.kind === "Mentorship"
            ? `Mentorluk · ${e.mentorshipField}`
            : [e.level && levelLabel[e.level], e.subject, e.topicName && `· ${e.topicName}`].filter(Boolean).join(" ")}
        </Badge>
      ))}
    </div>
  );
}

export function AvailabilityList({ items }: { items: Availability[] }) {
  const sorted = [...items].sort((a, b) =>
    DAYS.indexOf(a.dayOfWeek) - DAYS.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime));
  if (!sorted.length) return <p className="text-sm text-stone-500">Belirtilmemiş</p>;
  return (
    <ul className="space-y-1 text-sm text-stone-700">
      {sorted.map((a, i) => (
        <li key={i} className="flex justify-between gap-4">
          <span>{dayLabel[a.dayOfWeek]}</span>
          <span className="tabular-nums text-stone-500">{a.startTime.slice(0, 5)} – {a.endTime.slice(0, 5)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Rating({ avg, count }: { avg: number; count: number }) {
  return count
    ? <span className="text-sm text-stone-700">★ {avg.toFixed(1)} <span className="text-stone-400">({count})</span></span>
    : <span className="text-sm text-stone-400">Henüz puan yok</span>;
}

export function ReviewList({ data }: { data: VolunteerReview[] | undefined }) {
  if (!data) return <p className="text-sm text-stone-500">Yükleniyor…</p>;
  if (!data.length) return <p className="text-sm text-stone-500">Henüz yorum yok.</p>;
  return (
    <ul className="divide-y divide-stone-100">
      {data.map((r, i) => (
        <li key={i} className="py-3 first:pt-0">
          <div className="flex items-center justify-between gap-2">
            <StarRating value={r.score} size="text-base" />
            <span className="text-xs text-stone-400">{r.raterFirstName} · {sessionTypeLabel[r.sessionType]} · {formatDateTime(r.createdAt)}</span>
          </div>
          {r.comment && <p className="mt-1 text-sm text-stone-700">{r.comment}</p>}
        </li>
      ))}
    </ul>
  );
}
