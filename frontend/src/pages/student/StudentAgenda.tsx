// Öğrenci ana sayfası kartları: sıradaki randevu, bekleyen istekler, yaklaşan dersler (frontend-guide §7.3).
import { Link, useNavigate } from "react-router-dom";
import { lessonsApi, privateRequestsApi } from "../../api/endpoints";
import { parseUtc } from "../../api/http";
import { Badge, Button, Card } from "../../components/ui";
import { formatSlot } from "../../lib/format";
import { useAsync } from "../../lib/useAsync";
import { useHubEvent } from "../../realtime/RealtimeContext";

export function StudentAgenda() {
  const navigate = useNavigate();
  const reqs = useAsync(() => privateRequestsApi.mine(true), []);
  const lessons = useAsync(() => lessonsApi.mine(), []);
  useHubEvent("privateRequestUpdated", () => void reqs.reload());
  useHubEvent("lessonStarted", () => void lessons.reload());
  useHubEvent("lessonCancelled", () => void lessons.reload());

  const appointments = (reqs.data ?? [])
    .filter((r) => r.status === "Accepted" && r.session && (r.session.status === "Scheduled" || r.session.status === "Live"))
    .sort((a, b) => parseUtc(a.session!.startsAt).getTime() - parseUtc(b.session!.startsAt).getTime());
  const myTurn = (reqs.data ?? []).filter((r) => r.isMyTurn).length;
  const upcoming = (lessons.data ?? [])
    .filter((l) => l.status === "Scheduled" || l.status === "Live")
    .sort((a, b) => parseUtc(a.startsAt).getTime() - parseUtc(b.startsAt).getTime())
    .slice(0, 3);
  const next = appointments[0];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Sıradaki randevum</h2>
          <Link to="/student/requests" className="text-sm font-medium text-brand-700 hover:underline">
            İsteklerim{myTurn > 0 && <span className="ml-1 rounded-full bg-rose-600 px-1.5 text-xs text-white">{myTurn}</span>}
          </Link>
        </div>
        {next ? (
          <div className="mt-3 text-sm">
            <p className="font-medium text-stone-800">{next.volunteerName} · {next.kind === "Mentorship" ? "Mentorluk" : next.topicName ?? next.subject}</p>
            <p className="text-stone-500">{formatSlot(next.session!.startsAt)}</p>
            {next.session!.status === "Live"
              ? <Button className="mt-3" onClick={() => navigate(`/session/${next.session!.sessionId}`)}>Görüşmeye katıl</Button>
              : <Badge tone="sky">Planlandı</Badge>}
          </div>
        ) : (
          <p className="mt-3 text-sm text-stone-500">Randevun yok. Bir gönüllüden <Link to="/student/volunteers" className="text-brand-700 underline">birebir ders</Link> isteyebilirsin.</p>
        )}
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Yaklaşan derslerim</h2>
          <Link to="/student/lessons" className="text-sm font-medium text-brand-700 hover:underline">Dersler</Link>
        </div>
        {upcoming.length ? (
          <ul className="mt-3 space-y-2 text-sm">
            {upcoming.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2">
                <span><span className="font-medium text-stone-800">{l.title}</span><span className="block text-xs text-stone-500">{formatSlot(l.startsAt)} · {l.volunteerName}</span></span>
                {l.status === "Live" && <Button className="px-3 py-1" onClick={() => navigate(`/session/${l.id}`)}>Derse gir</Button>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-stone-500">Kayıtlı olduğun ders yok. <Link to="/student/lessons" className="text-brand-700 underline">Açık derslere göz at.</Link></p>
        )}
      </Card>
    </div>
  );
}
