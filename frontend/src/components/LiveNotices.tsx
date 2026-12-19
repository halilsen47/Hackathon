// Tüm sayfalarda çalışan anlık bildirimler ve "Devam eden oturumunuz var" bandı (frontend-guide §5.1, §6, §8.1).
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ratingsApi, sessionsApi } from "../api/endpoints";
import type { ActiveSession, PendingRating } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { formatDateTime, sessionTypeLabel } from "../lib/format";
import { useHubEvent } from "../realtime/RealtimeContext";
import { RatingDialog } from "./Dialogs";
import { useToast } from "./Toast";
import { Button } from "./ui";

/** SignalR olaylarını kullanıcıya kısa bildirim olarak gösterir. Sayfalar kendi listelerini ayrıca yeniler. */
export function NotificationCenter() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isStudent = user?.roles.includes("Student") ?? false;

  useHubEvent("lessonStarted", (e) => {
    toast.show(`"${e.title}" dersi başladı.`, { action: { label: "Derse gir", onClick: () => navigate(`/session/${e.lessonId}`) } });
  });
  useHubEvent("lessonCancelled", (e) => {
    toast.show(`"${e.title}" dersi iptal edildi.`, { tone: "error" });
  });
  useHubEvent("privateRequestUpdated", (r) => {
    const other = isStudent ? r.volunteerName : r.studentName;
    const page = isStudent ? "/student/requests" : "/volunteer/requests";
    const go = { label: "Göster", onClick: () => navigate(page) };
    if (r.status === "Accepted" && r.session?.status === "Live") {
      if (isStudent) {
        toast.show(`${other} ile randevun başladı.`, { action: { label: "Görüşmeye katıl", onClick: () => navigate(`/session/${r.session!.sessionId}`) } });
      }
      return;
    }
    if (r.status === "Accepted" && r.session?.status === "Completed") return; // puanlama ayrıca sorulur
    const text = {
      AwaitingVolunteer: isStudent ? `${other} isteğini görüntüledi.` : `${other} sana bir istek gönderdi.`,
      AwaitingStudent: `${other} yeni bir saat önerdi.`,
      Accepted: "Randevunuz onaylandı.",
      Rejected: `${other} isteği reddetti.`,
      Cancelled: `${other} randevuyu iptal etti.`,
      Expired: "Bir isteğin süresi doldu.",
    }[r.status];
    toast.show(text, { action: go });
  });
  useHubEvent("donationUpdated", (n) => {
    toast.show(`"${n.title}" ilanın güncellendi: ${n.pledgedQuantity}/${n.quantity} adet için bağış sözü var.`, {
      tone: "success", action: { label: "Göster", onClick: () => navigate("/student/needs") },
    });
  });
  return null;
}

/** Öğrenci ve gönüllü sayfalarının üstünde: canlı bir oturum varsa odaya dönüş bandı. */
export function ActiveSessionBanner() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [active, setActive] = useState<ActiveSession | null>(null);

  const load = useCallback(() => {
    sessionsApi.active().then((a) => setActive(a ?? null)).catch(() => setActive(null));
  }, []);

  useEffect(() => { load(); }, [load, pathname]);
  useHubEvent("questionUpdated", load);
  useHubEvent("lessonStarted", load);
  useHubEvent("privateRequestUpdated", load);
  useHubEvent("sessionEnded", load);
  useHubEvent("presenceChanged", load);
  useHubEvent("reconnected", load);

  if (!active || pathname === `/session/${active.sessionId}`) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-600 px-5 py-3 text-white shadow">
      <span className="flex items-center gap-2 text-sm">
        <span className="size-2.5 animate-pulse rounded-full bg-white" />
        <b>Devam eden bir oturumunuz var:</b> {active.title} <span className="opacity-80">({sessionTypeLabel[active.type]})</span>
      </span>
      <button onClick={() => navigate(`/session/${active.sessionId}`)} className="rounded-lg bg-white px-4 py-1.5 text-sm font-semibold text-rose-700">
        Odaya dön
      </button>
    </div>
  );
}

/** "Puanlamanızı bekleyen oturumlar" kartı (öğrenci ve gönüllü ana sayfaları). */
export function PendingRatingsCard() {
  const [items, setItems] = useState<PendingRating[]>([]);
  const [open, setOpen] = useState<PendingRating | null>(null);
  const load = useCallback(() => { ratingsApi.pending().then(setItems).catch(() => {}); }, []);
  useEffect(load, [load]);
  useHubEvent("sessionEnded", load);

  if (!items.length) return null;
  return (
    <div className="rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-200">
      <h2 className="font-semibold text-amber-900">Puanlamanızı bekleyen oturumlar</h2>
      <ul className="mt-3 space-y-2">
        {items.slice(0, 4).map((p) => (
          <li key={`${p.sessionId}-${p.rateeId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
            <span>
              <b>{p.rateeName}</b> · {p.title}
              <span className="block text-xs text-stone-500">{sessionTypeLabel[p.sessionType]} · {formatDateTime(p.endedAt)}</span>
            </span>
            <Button variant="secondary" className="px-3 py-1" onClick={() => setOpen(p)}>Puanla</Button>
          </li>
        ))}
      </ul>
      {open && <RatingDialog pending={open} onDone={() => { setOpen(null); load(); }} />}
    </div>
  );
}
