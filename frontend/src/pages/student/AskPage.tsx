// Öğrenci: anlık soru sor (frontend-guide §6.3). Demonun ana akışı.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { questionApi, ratingsApi } from "../../api/endpoints";
import { RatingDialog } from "../../components/Dialogs";
import { PendingRatingsCard } from "../../components/LiveNotices";
import { StudentAgenda } from "./StudentAgenda";
import { ApiError, errorMessage } from "../../api/http";
import type { PendingRating, Question } from "../../api/types";
import { Alert, Button, Card, PageHeader, Spinner, Textarea } from "../../components/ui";
import { useHubEvent } from "../../realtime/RealtimeContext";

const MIN = 10;
const MAX = 2000;
const WAITING = new Set(["Created", "Analyzing", "Matching", "Offered"]);

export function AskPage() {
  // "Fotoğrafla çöz" sayfasından gelindiyse okunan soru metni forma hazır gelir.
  const prefill = (useLocation().state as { prefill?: string } | null)?.prefill ?? "";
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setQuestion((await questionApi.current()) ?? null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // Açık soru varsa doğrudan durum ekranı açılır.
  useEffect(() => { void load(); }, [load]);

  useHubEvent("questionUpdated", (q) => {
    setQuestion((cur) => (!cur || cur.id === q.id ? q : cur));
  });
  useHubEvent("reconnected", () => void load());

  // SignalR kaçırırsa diye bekleme sırasında hafif yedek sorgu.
  const waitingId = question && WAITING.has(question.status) ? question.id : null;
  useEffect(() => {
    if (!waitingId) return;
    const id = window.setInterval(() => {
      questionApi.get(waitingId).then(setQuestion).catch(() => {});
    }, 5000);
    return () => window.clearInterval(id);
  }, [waitingId]);

  if (loading) return <Spinner label="Yükleniyor" />;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Soru sor" subtitle="Sorunu yaz, yapay zeka konusunu bulsun ve seni uygun gönüllüyle bağlasın." />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {question && question.status !== "Cancelled"
        ? <QuestionStatusCard question={question} onChange={setQuestion} onReset={() => setQuestion(null)} />
        : <AskForm key={prefill} onAsked={setQuestion} initial={prefill} />}
      <div className="mt-6 space-y-4">
        <PendingRatingsCard />
        <StudentAgenda />
      </div>
    </div>
  );
}

function AskForm({ onAsked, initial = "" }: { onAsked: (q: Question) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const len = text.trim().length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onAsked(await questionApi.ask(text.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.field("Text") ?? errorMessage(err) : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="q" className="block font-semibold text-stone-800">Sorun ne?</label>
        <Textarea
          id="q"
          className="min-h-40 text-base"
          maxLength={MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Örn. Rasyonel sayılarda toplama işlemini anlamadım, -3/4 + 2/5 kaç eder?"
        />
        <div className="flex items-center justify-between text-xs text-stone-500">
          <span>Ne kadar açık yazarsan o kadar doğru eğitmen bulunur.</span>
          <span className={len > 0 && len < MIN ? "text-rose-600" : ""}>{len}/{MAX}</span>
        </div>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={busy} disabled={len < MIN} className="w-full py-3 text-base">
          Eğitmen bul
        </Button>
      </form>
    </Card>
  );
}

function TopicLine({ q }: { q: Question }) {
  if (!q.topicName && !q.subject) return null;
  return (
    <p className="text-sm text-stone-600">
      Yapay zeka sorunu <b className="text-stone-900">{q.topicName ?? q.subject}</b> konusu olarak belirledi
      {q.subject && q.topicName && <> ({q.subject})</>}.
    </p>
  );
}

/** Bitmiş oturum için puanlama penceresini açar (bekleyen puanlama varsa). */
function RateSessionButton({ sessionId }: { sessionId: string }) {
  const [pending, setPending] = useState<PendingRating | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    ratingsApi.pending().then((l) => setPending(l.find((p) => p.sessionId === sessionId) ?? null)).catch(() => {});
  }, [sessionId]);
  if (!pending) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>Eğitmeni puanla</Button>
      {open && <RatingDialog pending={pending} onDone={(rated) => { setOpen(false); if (rated) setPending(null); }} />}
    </>
  );
}

function QuestionStatusCard({ question: q, onChange, onReset }: {
  question: Question; onChange: (q: Question) => void; onReset: () => void;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(fn: () => Promise<Question>) {
    setBusy(true);
    setError(null);
    try { onChange(await fn()); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  const body = (() => {
    switch (q.status) {
      case "Created":
      case "Analyzing":
      case "Matching":
        return (
          <>
            <Pulse />
            <h2 className="text-lg font-semibold">Sorun analiz ediliyor…</h2>
            <p className="text-sm text-stone-500">Konusunu ve zorluğunu belirliyoruz.</p>
          </>
        );
      case "Offered":
        return (
          <>
            <Pulse />
            <h2 className="text-lg font-semibold">Eğitmen aranıyor…</h2>
            <TopicLine q={q} />
            <p className="text-sm text-stone-500">
              {q.attemptCount > 1 ? `${q.attemptCount}. eğitmene soruldu.` : "Sana en uygun eğitmene soruldu."} Yanıt bekleniyor.
            </p>
          </>
        );
      case "InSession":
        return (
          <>
            <div className="grid size-14 place-items-center rounded-full bg-emerald-100 text-2xl">✓</div>
            <h2 className="text-lg font-semibold">Eğitmen bağlandı: {q.session?.volunteerName}</h2>
            <TopicLine q={q} />
            <Button onClick={() => q.session && navigate(`/session/${q.session.id}`)} className="px-6 py-3 text-base">Görüşmeye katıl</Button>
          </>
        );
      case "NoVolunteer":
        return (
          <>
            <h2 className="text-lg font-semibold">Şu an uygun eğitmen yok</h2>
            <p className="text-sm text-stone-500">Birkaç dakika sonra tekrar deneyebilir ya da gönüllüleri inceleyebilirsin.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button loading={busy} onClick={() => act(() => questionApi.ask(q.text))}>Tekrar dene</Button>
              <Link to="/student/lessons"><Button variant="secondary">Açık derslere bak</Button></Link>
              <Link to="/student/volunteers"><Button variant="secondary">Birebir ders iste</Button></Link>
            </div>
          </>
        );
      case "Completed":
        return (
          <>
            <div className="text-3xl">🎉</div>
            <h2 className="text-lg font-semibold">Görüşme tamamlandı</h2>
            <p className="text-sm text-stone-500">Gönüllü eğitmenine teşekkürler!</p>
            <div className="flex flex-wrap justify-center gap-2">
              {q.session && <RateSessionButton sessionId={q.session.id} />}
              <Button variant="secondary" onClick={onReset}>Yeni soru sor</Button>
            </div>
          </>
        );
      default:
        return null;
    }
  })();

  const cancellable = WAITING.has(q.status);

  return (
    <Card className="text-center">
      <div className="flex flex-col items-center gap-4 py-4">{body}</div>
      <blockquote className="mt-4 rounded-lg bg-stone-50 p-4 text-left text-sm text-stone-600">{q.text}</blockquote>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {cancellable && (
        <Button variant="ghost" loading={busy} className="mt-4" onClick={() => act(() => questionApi.cancel(q.id))}>
          Soruyu iptal et
        </Button>
      )}
    </Card>
  );
}

function Pulse() {
  return (
    <span className="relative flex size-14">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-500/40" />
      <span className="relative inline-flex size-14 rounded-full bg-brand-600" />
    </span>
  );
}
