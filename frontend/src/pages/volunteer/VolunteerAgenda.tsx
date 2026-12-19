// Gönüllü paneli kartları: sırası bende olan istekler, bugünkü randevu ve dersler (frontend-guide §7.3).
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { lessonsApi, privateRequestsApi } from "../../api/endpoints";
import { errorMessage, parseUtc } from "../../api/http";
import { Alert, Badge, Button, Card, EmptyState } from "../../components/ui";
import { formatSlot, minutesUntil } from "../../lib/format";
import { useAsync } from "../../lib/useAsync";
import { useHubEvent } from "../../realtime/RealtimeContext";

interface AgendaItem { key: string; kind: "lesson" | "private"; id: string; sessionId: string; title: string; who: string; startsAt: string; live: boolean }

export function VolunteerAgenda() {
  const navigate = useNavigate();
  const reqs = useAsync(() => privateRequestsApi.mine(true), []);
  const lessons = useAsync(() => lessonsApi.mine(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useHubEvent("privateRequestUpdated", () => void reqs.reload());

  const myTurn = (reqs.data ?? []).filter((r) => r.isMyTurn);
  const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
  const items: AgendaItem[] = [
    ...(reqs.data ?? []).filter((r) => r.status === "Accepted" && r.session && (r.session.status === "Scheduled" || r.session.status === "Live"))
      .map((r) => ({ key: `p${r.id}`, kind: "private" as const, id: r.id, sessionId: r.session!.sessionId, title: r.kind === "Mentorship" ? "Mentorluk görüşmesi" : r.topicName ?? "Özel ders", who: r.studentName, startsAt: r.session!.startsAt, live: r.session!.status === "Live" })),
    ...(lessons.data ?? []).filter((l) => l.status === "Scheduled" || l.status === "Live")
      .map((l) => ({ key: `l${l.id}`, kind: "lesson" as const, id: l.id, sessionId: l.id, title: l.title, who: `${l.enrolledCount}/${l.capacity} öğrenci`, startsAt: l.startsAt, live: l.status === "Live" })),
  ].filter((i) => i.live || parseUtc(i.startsAt) <= endOfDay)
    .sort((a, b) => parseUtc(a.startsAt).getTime() - parseUtc(b.startsAt).getTime());

  async function start(i: AgendaItem) {
    setBusy(i.key);
    setError(null);
    try {
      if (i.kind === "lesson") await lessonsApi.start(i.id);
      else await privateRequestsApi.start(i.id);
      navigate(`/session/${i.sessionId}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Yanıtını bekleyen istekler</h2>
          <Link to="/volunteer/requests" className="text-sm font-medium text-brand-700 hover:underline">Tüm istekler</Link>
        </div>
        {myTurn.length ? (
          <ul className="mt-3 space-y-2 text-sm">
            {myTurn.slice(0, 3).map((r) => (
              <li key={r.id} className="rounded-lg bg-amber-50 px-3 py-2">
                <b>{r.studentName}</b> · {r.kind === "Mentorship" ? "Mentorluk" : r.topicName}
                <span className="block text-xs text-stone-600">Önerilen: {formatSlot(r.currentProposal.startsAt)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-stone-500">Bekleyen istek yok.</p>}
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Bugünkü randevu ve derslerim</h2>
          <Link to="/volunteer/lessons" className="text-sm font-medium text-brand-700 hover:underline">Derslerim</Link>
        </div>
        {error && <div className="mt-3"><Alert>{error}</Alert></div>}
        {items.length ? (
          <ul className="mt-3 space-y-2 text-sm">
            {items.map((i) => {
              const startable = minutesUntil(i.startsAt) <= 15;
              return (
                <li key={i.key} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-stone-800">{i.title}</span> <Badge>{i.kind === "lesson" ? "Açık ders" : "Randevu"}</Badge>
                    <span className="block text-xs text-stone-500">{formatSlot(i.startsAt)} · {i.who}</span>
                  </span>
                  {i.live
                    ? <Button className="px-3 py-1" onClick={() => navigate(`/session/${i.sessionId}`)}>Odaya gir</Button>
                    : <Button className="px-3 py-1" disabled={!startable} loading={busy === i.key} onClick={() => start(i)} title={startable ? undefined : "En erken 15 dk kala başlatılabilir"}>
                        {startable ? "Başlat" : "15 dk kala açılır"}
                      </Button>}
                </li>
              );
            })}
          </ul>
        ) : <div className="mt-3"><EmptyState title="Bugün planlı bir şey yok" /></div>}
      </Card>
    </div>
  );
}
