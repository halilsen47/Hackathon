// Oturum odası (frontend-guide §6.5): görüntü (Jitsi) + ortak dijital tahta + altyazı şeridi.
// Tahta canlı odadan (SignalR) senkron çalışır: eğitmen yazar, öğrenci izler; eğitmen isterse öğrenciye kalem verir.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { questionApi } from "../../api/endpoints";
import { errorMessage } from "../../api/http";
import type { Caption, PaceWarning, Question, RoomMember } from "../../api/types";
import { homePathFor, useAuth } from "../../auth/AuthContext";
import { JitsiFrame } from "../../components/JitsiFrame";
import { Whiteboard } from "../../components/Whiteboard";
import { Alert, Badge, Button, Spinner } from "../../components/ui";
import { cx } from "../../lib/cx";
import { useSpeechCaptions, type SpeechStatus } from "../../lib/useSpeechCaptions";
import { useHubEvent, useRealtimeState } from "../../realtime/RealtimeContext";
import { useLiveRoom } from "../../realtime/useLiveRoom";

export function SessionRoom() {
  const { questionId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    questionApi.get(questionId).then(setQ).catch((e) => setError(errorMessage(e)));
  }, [questionId]);
  useHubEvent("questionUpdated", (u) => { if (u.id === questionId) setQ(u); });

  const s = q?.session ?? null;
  const live = q?.status === "InSession";
  const room = useLiveRoom(live && s ? s.id : null);
  const hub = useRealtimeState();
  const isHost = room.joined ? room.isHost : (s?.volunteerId === user?.id);
  const captionsOn = room.joined ? room.captionsEnabled : !!s?.captionsEnabled;
  const [broadcast, setBroadcast] = useState(true); // eğitmen altyazı yayınını durdurabilir

  // Oturum bittiyse (karşı taraf bitirdi ya da sessionEnded geldi) ana sayfaya dön.
  // TODO: puanlama ekranı (frontend-guide §6.9) buraya gelecek.
  const done = room.ended || q?.status === "Completed" || q?.status === "Cancelled";
  // Eğitmenin konuşması yalnızca altyazı isteyen öğrenci varsa metne çevrilir.
  const speech = useSpeechCaptions(room.joined && isHost && captionsOn && broadcast && !done, room.sendCaption);
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => navigate(homePathFor(user), { replace: true }), 2500);
    return () => window.clearTimeout(id);
  }, [done, navigate, user]);

  async function finish() {
    setEnding(true);
    try {
      await questionApi.complete(questionId);
      navigate(homePathFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setEnding(false);
    }
  }

  if (error && !q) return <Alert>{error}</Alert>;
  if (!q) return <Spinner label="Oturum yükleniyor" />;
  if (!s) return <Alert tone="amber">Bu soru için henüz bir oturum başlamadı.</Alert>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">{s.title || q.topicName || "Soru çözümü"}</h1>
          <p className="text-sm text-stone-500">
            {isHost ? `Öğrenci: ${s.studentName}` : `Eğitmen: ${s.volunteerName}`}
            {q.subject && <> · {q.subject}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {captionsOn && <Badge tone="amber">Altyazı açık</Badge>}
          {done ? <Badge tone="green">Oturum bitti, yönlendiriliyorsunuz…</Badge>
            : <Button variant="danger" loading={ending} onClick={finish}>Oturumu bitir</Button>}
        </div>
      </div>

      {isHost && room.paceWarning && <PaceBanner w={room.paceWarning} />}
      {isHost && captionsOn && (
        <Alert tone="amber">Bu öğrenci altyazı kullanıyor; tane tane ve biraz yavaş konuşun.</Alert>
      )}
      {error && <Alert>{error}</Alert>}
      {room.error && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <span>{room.error}</span>
          <button onClick={room.clearError} className="font-semibold">Kapat</button>
        </div>
      )}

      <details className="rounded-lg bg-white px-4 py-2 text-sm ring-1 ring-stone-200">
        <summary className="cursor-pointer font-medium text-stone-600">Soru</summary>
        <p className="mt-2 text-stone-700">{q.text}</p>
      </details>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <VideoPanel url={s.meetingUrl} displayName={user?.fullName} />
          <MembersPanel
            members={room.members}
            joined={room.joined}
            isHost={isHost}
            me={user?.id}
            onToggle={(m) => room.setDrawPermission(m.userId, !m.canDraw)}
          />
        </div>
        <Whiteboard
          className="order-first lg:order-none"
          ops={room.board}
          canDraw={room.joined && room.canDraw && !done}
          canClear={isHost}
          onOp={room.draw}
          footer={!room.joined && !done ? (
            <p className="px-3 py-2 text-xs text-stone-500">
              {hub === "disconnected" ? "Anlık bağlantı kurulamadı; backend çalışıyor mu? Sayfayı yenileyin." : "Tahtaya bağlanılıyor…"}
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

function MembersPanel({ members, joined, isHost, me, onToggle }: {
  members: RoomMember[]; joined: boolean; isHost: boolean; me?: string; onToggle: (m: RoomMember) => void;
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
