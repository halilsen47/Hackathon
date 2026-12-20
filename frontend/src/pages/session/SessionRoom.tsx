// Oturum odası (frontend-guide §7.7): anlık soru, birebir randevu ve açık ders için tek sayfa: /session/:sessionId.
// Görüntü (Jitsi) + ortak dijital tahta + canlı altyazı. Bitince puanlama penceresi açılır.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { lessonsApi, privateRequestsApi, questionApi, ratingsApi, sessionsApi } from "../../api/endpoints";
import { QuestionPhoto } from "../../components/QuestionPhoto";
import { errorMessage } from "../../api/http";
import type { ActiveSession, Caption, PaceWarning, PendingRating, Question, RoomMember } from "../../api/types";
import { homePathFor, useAuth } from "../../auth/AuthContext";
import { ComplaintDialog, RatingDialog } from "../../components/Dialogs";
import { JitsiFrame } from "../../components/JitsiFrame";
import { Whiteboard } from "../../components/Whiteboard";
import { Alert, Badge, Button, Card, Spinner } from "../../components/ui";
import { cx } from "../../lib/cx";
import { sessionTypeLabel } from "../../lib/format";
import { useSpeechCaptions, type SpeechStatus } from "../../lib/useSpeechCaptions";
import { useHubEvent, useRealtimeState } from "../../realtime/RealtimeContext";
import { useLiveRoom } from "../../realtime/useLiveRoom";

type Phase = "loading" | "live" | "inactive" | "ended";

export function SessionRoom() {
  const { sessionId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const hub = useRealtimeState();
  const [info, setInfo] = useState<ActiveSession | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [rating, setRating] = useState<PendingRating | null>(null);
  const [report, setReport] = useState<RoomMember | null>(null);
  const [broadcast, setBroadcast] = useState(true); // eğitmen altyazı yayınını durdurabilir
  const goHome = () => navigate(homePathFor(user), { replace: true });

  // Türü, rolü ve görüşme linkini aktif oturumdan al (frontend-guide §7.7).
  useEffect(() => {
    let alive = true;
    sessionsApi.active()
      .then((a) => {
        if (!alive) return;
        if (a && a.sessionId === sessionId) {
          setInfo(a);
          setPhase("live");
          if (a.questionId) questionApi.get(a.questionId).then(setQuestion).catch(() => {});
        } else {
          setPhase("inactive");
        }
      })
      .catch((e) => { if (alive) { setError(errorMessage(e)); setPhase("inactive"); } });
    return () => { alive = false; };
  }, [sessionId]);

  const room = useLiveRoom(phase === "live" ? sessionId : null);
  const isHost = info?.isVolunteer ?? false;
  const captionsOn = room.joined ? room.captionsEnabled : !!info?.captionsEnabled;
  const speech = useSpeechCaptions(phase === "live" && room.joined && isHost && captionsOn && broadcast, room.sendCaption);

  // Oturum bitti: oda kapanır, puanlama penceresi açılır (yoksa ana sayfaya dönülür).
  async function afterEnd() {
    setPhase("ended");
    try {
      const pending = (await ratingsApi.pending()).filter((p) => p.sessionId === sessionId);
      // Açık derste eğitmenin puanlaması isteğe bağlı: sormadan dön.
      if (pending.length && !(isHost && info?.type === "OpenLesson")) { setRating(pending[0]); return; }
    } catch { /* puanlama hatırlatması ana sayfada da var */ }
    window.setTimeout(goHome, 1500);
  }

  useHubEvent("sessionEnded", (e) => { if (e.sessionId === sessionId && phase === "live") void afterEnd(); });
  useHubEvent("questionUpdated", (q) => {
    if (q.id === info?.questionId) {
      setQuestion(q);
      if ((q.status === "Completed" || q.status === "Cancelled") && phase === "live") void afterEnd();
    }
  });
  useEffect(() => { if (room.ended && phase === "live") void afterEnd(); }); // eslint-disable-line

  // Bitirme düğmesi türe göre (frontend-guide §7.7 tablosu).
  const canFinish = info ? info.type === "Instant" || isHost : false;
  async function finish() {
    if (!info) return;
    setEnding(true);
    setError(null);
    try {
      if (info.type === "Instant" && info.questionId) {
        await questionApi.complete(info.questionId);
      } else if (info.type === "Private") {
        const req = (await privateRequestsApi.mine(true)).find((r) => r.session?.sessionId === sessionId);
        if (!req) throw new Error("Randevu bulunamadı.");
        await privateRequestsApi.complete(req.id);
      } else if (info.type === "OpenLesson") {
        await lessonsApi.complete(sessionId);
      }
      await afterEnd();
    } catch (err) {
      setError(err instanceof Error && !("status" in err) ? err.message : errorMessage(err));
    } finally {
      setEnding(false);
    }
  }

  if (phase === "loading") return <Spinner label="Oturum yükleniyor" />;

  if (phase !== "live" || !info) {
    return (
      <div className="mx-auto max-w-lg">
        <Card className="text-center">
          {phase === "ended" ? (
            <><div className="text-3xl">👋</div><h1 className="mt-2 text-xl font-bold">Oturum bitti</h1><p className="mt-1 text-stone-500">Katıldığın için teşekkürler.</p></>
          ) : (
            <><h1 className="text-xl font-bold">Bu oturum şu an açık değil</h1>
              <p className="mt-1 text-stone-500">Oturum henüz başlamamış ya da bitmiş olabilir.</p></>
          )}
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          <Button className="mt-5" onClick={goHome}>Ana sayfaya dön</Button>
        </Card>
        {rating && <RatingDialog pending={rating} onDone={() => { setRating(null); goHome(); }} />}
      </div>
    );
  }

  const others = room.members.filter((m) => m.userId !== user?.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{sessionTypeLabel[info.type]}</p>
          <h1 className="text-xl font-bold text-stone-900">{info.title || question?.topicName || "Oturum"}</h1>
          <p className="text-sm text-stone-500">
            {others.length ? others.map((m) => m.name).join(", ") : "Karşı taraf bekleniyor"}
            {question?.subject && <> · {question.subject}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {captionsOn && <Badge tone="amber">Altyazı açık</Badge>}
          {canFinish && <Button variant="danger" loading={ending} onClick={finish}>Oturumu bitir</Button>}
        </div>
      </div>

      {isHost && room.paceWarning && <PaceBanner w={room.paceWarning} />}
      {isHost && captionsOn && (
        <Alert tone="amber">Bu oturumda altyazı kullanan bir öğrenci var; tane tane ve biraz yavaş konuşun.</Alert>
      )}
      {error && <Alert>{error}</Alert>}
      {room.error && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <span>{room.error}</span>
          <button onClick={room.clearError} className="font-semibold">Kapat</button>
        </div>
      )}

      {question && (
        <details open={question.hasImage} className="rounded-lg bg-white px-4 py-2 text-sm ring-1 ring-stone-200">
          <summary className="cursor-pointer font-medium text-stone-600">Soru{question.hasImage && " (fotoğraflı)"}</summary>
          <p className="mt-2 whitespace-pre-line text-stone-700">{question.text}</p>
          {question.hasImage && <QuestionPhoto questionId={question.id} className="mt-2 max-w-md" />}
        </details>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <VideoPanel url={info.meetingUrl} displayName={user?.fullName} />
          <MembersPanel
            members={room.members}
            joined={room.joined}
            isHost={isHost}
            me={user?.id}
            onToggle={(m) => room.setDrawPermission(m.userId, !m.canDraw)}
            onReport={setReport}
          />
        </div>
        <Whiteboard
          className="order-first lg:order-none"
          ops={room.board}
          canDraw={room.joined && room.canDraw}
          canClear={isHost}
          onOp={room.draw}
          footer={!room.joined ? (
            <p className="px-3 py-2 text-xs text-stone-500">
              {hub === "disconnected" ? "Anlık bağlantı kurulamadı; backend çalışıyor mu? Sayfayı yenileyin." : "Odaya bağlanılıyor…"}
            </p>
          ) : null}
        />
      </div>

      {captionsOn && (
        <CaptionStrip
          captions={room.captions}
          interim={room.interim}
          isHost={isHost}
          speech={speech}
          broadcast={broadcast}
          onToggle={() => setBroadcast((b) => !b)}
        />
      )}

      {report && (
        <ComplaintDialog reportedUserId={report.userId} reportedName={report.name} sessionId={sessionId} onClose={() => setReport(null)} />
      )}
    </div>
  );
}

function VideoPanel({ url, displayName }: { url: string | null; displayName?: string }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-stone-900 ring-1 ring-stone-800">
      {url ? (
        <>
          <JitsiFrame url={url} displayName={displayName} className="aspect-video w-full" />
          <a href={url} target="_blank" rel="noreferrer" className="block px-4 py-2 text-xs text-stone-300 hover:text-white">
            Görüntü açılmazsa yeni sekmede aç ↗ <span className="text-stone-500">(o zaman bu sayfadaki görüntüyü kullanmayın)</span>
          </a>
        </>
      ) : (
        <div className="grid aspect-video place-items-center p-8 text-sm text-stone-400">Görüşme bağlantısı oluşturulmadı.</div>
      )}
    </div>
  );
}

function MembersPanel({ members, joined, isHost, me, onToggle, onReport }: {
  members: RoomMember[]; joined: boolean; isHost: boolean; me?: string;
  onToggle: (m: RoomMember) => void; onReport: (m: RoomMember) => void;
}) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <h2 className="mb-2 text-sm font-semibold text-stone-700">Odadakiler</h2>
      {!joined ? <p className="text-sm text-stone-500">Bağlanılıyor…</p> : (
        <ul className="space-y-1.5">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-500" />
                <span className="font-medium text-stone-800">{m.name}{m.userId === me && " (siz)"}</span>
                <span className="text-xs text-stone-500">{m.role === "Volunteer" ? "Eğitmen" : "Öğrenci"}</span>
              </span>
              <span className="flex items-center gap-1">
              {m.role === "Student" && (isHost ? (
                <button
                  onClick={() => onToggle(m)}
                  className={cx(
                    "rounded-full px-3 py-1 text-xs font-semibold ring-1",
                    m.canDraw ? "bg-brand-700 text-white ring-brand-700" : "text-stone-700 ring-stone-300 hover:bg-stone-50",
                  )}
                >
                  {m.canDraw ? "✎ Kalemi geri al" : "✎ Kalem ver"}
                </button>
              ) : m.canDraw && <Badge tone="brand">✎ Kalem açık</Badge>)}
              {m.userId !== me && (
                <button onClick={() => onReport(m)} title="Şikâyet et" aria-label={`${m.name} adlı kişiyi şikâyet et`}
                  className="grid size-7 place-items-center rounded-md text-stone-400 hover:bg-rose-50 hover:text-rose-600">⚑</button>
              )}
              </span>
            </li>
          ))}
          {members.length === 1 && <li className="text-xs text-stone-400">Karşı taraf henüz odaya girmedi.</li>}
        </ul>
      )}
    </div>
  );
}

/** Eğitmene 5 sn'lik "yavaşlayın" bandı (frontend-guide §6.5). */
function PaceBanner({ w }: { w: PaceWarning }) {
  return (
    <div role="alert" className="sticky top-16 z-10 flex items-center gap-3 rounded-xl bg-amber-400 px-5 py-3 font-semibold text-amber-950 shadow-lg">
      <span className="text-2xl">🐢</span>
      {w.reason === "tooFast"
        ? `Biraz yavaşlayın, altyazı geride kalıyor (dakikada ${w.wordsPerMinute} kelime).`
        : "Altyazı gecikiyor, cümleler arasında kısa duraklar verin."}
    </div>
  );
}

const speechLabel: Record<SpeechStatus, string> = {
  listening: "Sesiniz altyazıya çevriliyor",
  off: "Altyazı yayını durduruldu",
  unsupported: "Bu tarayıcı konuşma tanımayı desteklemiyor; Chrome veya Edge kullanın.",
  denied: "Mikrofon izni verilmedi; adres çubuğundan izin verip sayfayı yenileyin.",
  error: "Konuşma tanıma hata verdi; yayını kapatıp açmayı deneyin.",
};

/**
 * Altyazı şeridi. Öğrencide büyük ve yüksek kontrastlı; eğitmende yayın durumu ve kendi altyazısı.
 * Eğitmenin tarayıcısı konuşmayı Web Speech API ile metne çevirip SendCaption ile odaya yollar.
 */
function CaptionStrip({ captions, interim, isHost, speech, broadcast, onToggle }: {
  captions: Caption[]; interim: Caption | null; isHost: boolean;
  speech: SpeechStatus; broadcast: boolean; onToggle: () => void;
}) {
  const last = captions.slice(-2);
  const empty = last.length === 0 && !interim;
  return (
    <section aria-label="Canlı altyazı" className="rounded-2xl bg-black px-6 py-5 text-white">
      {isHost && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-3 text-sm">
          <span className="flex items-center gap-2">
            <span className={cx("size-2.5 rounded-full", speech === "listening" ? "animate-pulse bg-rose-500" : "bg-stone-500")} />
            {speechLabel[speech]}
          </span>
          {speech !== "unsupported" && (
            <button onClick={onToggle} className="rounded-full bg-white/10 px-3 py-1 font-semibold hover:bg-white/20">
              {broadcast ? "Yayını durdur" : "Yayını başlat"}
            </button>
          )}
        </div>
      )}
      <div aria-live="polite" className={cx("space-y-1", isHost ? "text-lg" : "text-2xl leading-snug sm:text-3xl")}>
        {empty && <p className="text-white/50">{isHost ? "Konuşmaya başladığınızda altyazı burada görünür." : "Eğitmen konuştuğunda altyazı burada görünecek."}</p>}
        {last.map((c, i) => (
          <p key={`${c.at}-${i}`} className={i < last.length - 1 || interim ? "text-white/60" : "text-white"}>{c.text}</p>
        ))}
        {interim && <p className="text-yellow-300">{interim.text}</p>}
      </div>
    </section>
  );
}
