// Öğrenci: tek sayfada soru sor (frontend-guide §7.3). Demonun ana akışı.
// Metin ve fotoğraf aynı kutuda; öğrenci [Yapay zekaya çözdür] ya da [Gönüllü eğitmen bul] seçer.
// Taslak (metin + fotoğraf) sayfa state'inde kalır: iki yol arasında geçerken hiçbir şey yeniden girilmez.
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { questionApi, ratingsApi, solverApi, type SolveResult } from "../../api/endpoints";
import { RatingDialog } from "../../components/Dialogs";
import { PendingRatingsCard } from "../../components/LiveNotices";
import { Markdown } from "../../components/Markdown";
import { QuestionPhoto } from "../../components/QuestionPhoto";
import { StudentAgenda } from "./StudentAgenda";
import { ApiError, errorMessage } from "../../api/http";
import type { PendingRating, Question } from "../../api/types";
import { Alert, Badge, Button, Card, PageHeader, Spinner, Textarea } from "../../components/ui";
import { cx } from "../../lib/cx";
import { ImageReadError, resizeImage } from "../../lib/resizeImage";
import { useHubEvent } from "../../realtime/RealtimeContext";

const MIN_TUTOR = 10;   // eğitmene giden metinli soru (fotoğraf yoksa)
const MIN_AI = 3;       // yapay zekaya giden yazılı soru
const MAX = 2000;
const MAX_BYTES = 5 * 1024 * 1024;
const WAITING = new Set(["Created", "Analyzing", "Matching", "Offered"]);

interface Draft { text: string; image: { blob: Blob; url: string } | null }

function apiError(err: unknown, field?: string): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return "Fotoğraf çok büyük. Daha küçük bir fotoğraf deneyin.";
    if (err.status === 429) return err.retryAfter
      ? `Çok sık denedin. ${err.retryAfter} saniye sonra tekrar dene.`
      : "Çok sık denedin. Biraz bekleyip tekrar dene.";
    if (err.status === 400) return (field && err.field(field)) ?? err.field("image") ?? errorMessage(err);
  }
  return errorMessage(err);
}

/**
 * Eğitmene gidecek metin: öğrencinin yazdığı + (yapay zeka çözdüyse) fotoğraftan okunan soru.
 * Böylece eşleştirme fotoğraftaki soruya göre yapılır ve backend fotoğrafı ikinci kez okutmaz.
 */
function tutorText(typed: string, recognized?: string): string {
  const t = typed.trim();
  const r = (recognized ?? "").trim();
  const combined = r && !t.includes(r) ? (t ? `${t}\n${r}` : r) : t;
  return combined.slice(0, MAX);
}

export function AskPage() {
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ text: "", image: null });
  const [ai, setAi] = useState<SolveResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [tutorBusy, setTutorBusy] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const aiRef = useRef<HTMLDivElement>(null);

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

  // Önizleme adresini temizle.
  useEffect(() => () => { if (draft.image) URL.revokeObjectURL(draft.image.url); }, [draft.image]);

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

  /** Yapay zekaya çözdür: fotoğraf varsa fotoğraf + yazılan metin, yoksa yazılı soru. */
  async function solveWithAi(textOverride?: string) {
    if (aiBusy) return;
    const text = (textOverride ?? draft.text).trim();
    setAiBusy(true);
    setAiError(null);
    window.setTimeout(() => aiRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    try {
      const r = draft.image && textOverride === undefined
        ? await solverApi.photo(draft.image.blob, text || undefined)
        : await solverApi.text(text);
      setAi(r);
    } catch (err) {
      setAiError(apiError(err, "text"));
    } finally {
      setAiBusy(false);
    }
  }

  /** Gönüllü eğitmen bul: fotoğraf varsa fotoğraflı soru. Metne yapay zekanın okuduğu soru da eklenir. */
  async function findTutor(recognized?: string) {
    if (tutorBusy) return;
    const text = tutorText(draft.text, recognized ?? ai?.recognizedText);
    setTutorBusy(true);
    setTutorError(null);
    try {
      const subject = ai?.subject ?? null; // yapay zeka çözdüyse ders ipucu: eşleştirme fotoğraftaki soruya göre
      const q = draft.image
        ? await questionApi.askWithPhoto(draft.image.blob, text || undefined, subject)
        : await questionApi.ask(text, subject);
      setQuestion(q);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setTutorError(apiError(err, "text"));
    } finally {
      setTutorBusy(false);
    }
  }

  function reset() {
    setQuestion(null);
    setDraft({ text: "", image: null });
    setAi(null);
    setAiError(null);
    setTutorError(null);
  }

  if (loading) return <Spinner label="Yükleniyor" />;

  const active = question && question.status !== "Cancelled";
  const hasDraft = !!draft.image || draft.text.trim().length > 0;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Soru sor" subtitle="Sorunu yaz ya da fotoğrafını ekle; yapay zekaya çözdür veya gönüllü bir eğitmenle bağlan." />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {active
        ? (
          <QuestionStatusCard
            question={question}
            onChange={setQuestion}
            onReset={reset}
            retry={() => (hasDraft ? findTutor() : questionApi.ask(question.text).then(setQuestion).catch((e) => setTutorError(apiError(e))))}
            retryBusy={tutorBusy}
            retryError={tutorError}
            onAi={() => (hasDraft ? solveWithAi() : solveWithAi(question.text))}
            aiBusy={aiBusy}
            aiShown={!!ai}
          />
        )
        : (
          <AskComposer
            draft={draft}
            setDraft={setDraft}
            onAi={() => { setAi(null); void solveWithAi(); }}
            onTutor={() => void findTutor()}
            aiBusy={aiBusy}
            tutorBusy={tutorBusy}
            error={tutorError}
          />
        )}

      <div ref={aiRef} className="scroll-mt-4">
        {(aiBusy || ai || aiError) && (
          <AiResultCard
            key={ai ? `${ai.recognizedText}|${ai.answer}` : "bos"}
            result={ai}
            busy={aiBusy}
            error={aiError}
            hasImage={!!draft.image}
            canAskTutor={!active}
            tutorBusy={tutorBusy}
            onResolve={(text) => void solveWithAi(text)}
            onAskTutor={(recognized) => void findTutor(recognized)}
          />
        )}
      </div>

      <div className="mt-6 space-y-4">
        <PendingRatingsCard />
        <StudentAgenda />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- soru kutusu

function AskComposer({ draft, setDraft, onAi, onTutor, aiBusy, tutorBusy, error }: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onAi: () => void;
  onTutor: () => void;
  aiBusy: boolean;
  tutorBusy: boolean;
  error: string | null;
}) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const len = draft.text.trim().length;
  const busy = aiBusy || tutorBusy;
  const canTutor = !!draft.image || len >= MIN_TUTOR;
  const canAi = !!draft.image || len >= MIN_AI;

  async function pick(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith("image/")) { setPhotoError("Lütfen bir fotoğraf seçin."); return; }
    setPreparing(true);
    try {
      const blob = await resizeImage(file); // uzun kenar ≤1600 px, JPEG
      if (blob.size > MAX_BYTES) { setPhotoError("Fotoğraf küçültüldükten sonra bile 5 MB'den büyük. Başka bir fotoğraf deneyin."); return; }
      setDraft({ ...draft, image: { blob, url: URL.createObjectURL(blob) } });
    } catch (err) {
      setPhotoError(err instanceof ImageReadError ? err.message : "Fotoğraf işlenemedi.");
    } finally {
      setPreparing(false);
    }
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => { void pick(e.target.files?.[0]); e.target.value = ""; };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); void pick(e.dataTransfer.files?.[0]); };

  return (
    <Card>
      <div
        className="space-y-3"
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <label htmlFor="q" className="block font-semibold text-stone-800">Sorun ne?</label>
        <Textarea
          id="q"
          className={cx("min-h-36 text-base", dragging && "ring-2 ring-brand-500")}
          maxLength={MAX}
          value={draft.text}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          placeholder={draft.image
            ? "İstersen ekle: hangi kısmı anlamadın? (ör. sadece 2. soru)"
            : "Örn. Rasyonel sayılarda toplama işlemini anlamadım, -3/4 + 2/5 kaç eder?"}
        />

        {/* Gizli dosya seçiciler: biri galeri/dosya, biri telefonda doğrudan arka kamera */}
        <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={onFile} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />

        {draft.image ? (
          <div className="flex items-start gap-3 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
            <img src={draft.image.url} alt="Eklenen soru fotoğrafı" className="h-24 w-32 rounded-lg bg-white object-contain ring-1 ring-stone-200" />
            <div className="flex-1 text-sm">
              <p className="font-medium text-stone-800">Fotoğraf eklendi</p>
              <p className="text-stone-500">Yapay zeka okuyup çözer; eğitmen bulursan eğitmen de görür.</p>
              {!busy && (
                <div className="mt-2 flex gap-3">
                  <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => galleryRef.current?.click()}>Değiştir</button>
                  <button type="button" className="font-medium text-rose-600 hover:underline" onClick={() => setDraft({ ...draft, image: null })}>Kaldır</button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-dashed border-stone-200 px-4 py-3">
            <span className="text-xl" aria-hidden>📷</span>
            <span className="mr-auto text-sm text-stone-600">{preparing ? "Fotoğraf hazırlanıyor…" : "Sorunun fotoğrafını da ekleyebilirsin"}</span>
            <Button type="button" variant="secondary" onClick={() => cameraRef.current?.click()} disabled={preparing || busy}>Fotoğraf çek</Button>
            <Button type="button" variant="secondary" onClick={() => galleryRef.current?.click()} disabled={preparing || busy}>Galeriden seç</Button>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-stone-500">
          <span>Fotoğrafın yapay zeka servisine ve soruyu kabul eden eğitmene gösterilir; yüzünü veya kişisel bilgilerini içeren fotoğraf yükleme.</span>
          <span className={cx("ml-3 shrink-0", len > 0 && !draft.image && len < MIN_TUTOR && "text-rose-600")}>{len}/{MAX}</span>
        </div>
        {(photoError || error) && <Alert>{photoError ?? error}</Alert>}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" variant="secondary" loading={aiBusy} disabled={!canAi || busy} onClick={onAi} className="py-3 text-base">
            ✨ Yapay zekaya çözdür
          </Button>
          <Button type="button" loading={tutorBusy} disabled={!canTutor || busy} onClick={onTutor} className="py-3 text-base">
            Gönüllü eğitmen bul
          </Button>
        </div>
        {!draft.image && len > 0 && len < MIN_TUTOR && (
          <p className="text-center text-xs text-stone-500">Eğitmen bulmak için en az {MIN_TUTOR} karakter yaz ya da fotoğraf ekle.</p>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- yapay zeka çözümü

function AiResultCard({ result, busy, error, hasImage, canAskTutor, tutorBusy, onResolve, onAskTutor }: {
  result: SolveResult | null;
  busy: boolean;
  error: string | null;
  hasImage: boolean;
  canAskTutor: boolean;
  tutorBusy: boolean;
  onResolve: (text: string) => void;
  onAskTutor: (recognized: string) => void;
}) {
  const [edited, setEdited] = useState(result?.recognizedText ?? "");
  const [elapsed, setElapsed] = useState(0);

  // Uzun sürebilir (10-60 sn): geçen süreyi göster.
  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  return (
    <Card className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-stone-900">✨ Yapay zeka çözümü</h2>
        {result?.subject && <Badge tone="brand">{result.subject}</Badge>}
      </div>

      {busy && (
        <div className="flex items-center justify-center gap-3 py-6 text-sm text-stone-500" role="status">
          <span className="size-5 animate-spin rounded-full border-2 border-brand-600 border-r-transparent" />
          <span>
            Soru çözülüyor… <span className="tabular-nums">{elapsed} sn</span>
            {elapsed >= 8 && <span className="block text-xs">Bu işlem 30 saniyeyi bulabilir, sayfadan ayrılma.</span>}
          </span>
        </div>
      )}
      {error && !busy && <Alert>{error}</Alert>}

      {result && !busy && (
        <div className="space-y-4">
          {hasImage && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-stone-500">Okunan soru</p>
              <Textarea aria-label="Okunan soru" maxLength={MAX} value={edited} onChange={(e) => setEdited(e.target.value)} className="min-h-24" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-stone-500">Yanlış okunduysa düzelt ve tekrar çözdür.</p>
                <Button variant="secondary" disabled={edited.trim().length < MIN_AI || edited.trim() === result.recognizedText.trim()} onClick={() => onResolve(edited.trim())}>
                  Düzelttim, tekrar çöz
                </Button>
              </div>
            </div>
          )}

          {!result.confident && (
            <Alert tone="amber">⚠️ Yapay zeka bu çözümden emin değil. Sonucu kontrol et ya da bir gönüllü eğitmene sor.</Alert>
          )}
          {result.source === "backend" && <Alert tone="sky">Yapay zeka şu an çevrimdışı.</Alert>}

          {result.answer && (
            <div>
              <p className="text-sm font-semibold text-stone-500">Cevap</p>
              <div className="mt-1 rounded-xl bg-emerald-50 px-4 py-3 text-lg font-semibold text-emerald-900 ring-1 ring-emerald-200">
                <Markdown>{result.answer}</Markdown>
              </div>
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-stone-500">{result.answer ? "Adım adım çözüm" : "Açıklama"}</p>
            <div className="mt-2"><Markdown>{result.explanation}</Markdown></div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
            <p className="text-xs text-stone-500">Bu çözüm yapay zeka tarafından üretildi, hatalı olabilir.</p>
            {canAskTutor && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-stone-600">Hâlâ anlamadın mı?</span>
                <Button loading={tutorBusy} onClick={() => onAskTutor(edited)}>Gönüllü eğitmen bul</Button>
              </div>
            )}
          </div>
        </div>
      )}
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

function QuestionStatusCard({ question: q, onChange, onReset, retry, retryBusy, retryError, onAi, aiBusy, aiShown }: {
  question: Question; onChange: (q: Question) => void; onReset: () => void;
  retry: () => void; retryBusy: boolean; retryError: string | null;
  onAi: () => void; aiBusy: boolean; aiShown: boolean;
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
            {!aiShown && (
              <p className="text-sm text-stone-600">
                Beklemek istemiyor musun?{" "}
                <button type="button" className="font-semibold text-brand-700 hover:underline disabled:opacity-50" disabled={aiBusy} onClick={onAi}>
                  Yapay zekaya çözdür
                </button>
              </p>
            )}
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
            <h2 className="text-lg font-semibold">Şu an uygun eğitmen bulunamadı</h2>
            <p className="text-sm text-stone-500">İstersen yapay zekaya çözdürebilir ya da birkaç dakika sonra tekrar deneyebilirsin.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {!aiShown && <Button loading={aiBusy} onClick={onAi}>✨ Yapay zekaya çözdür</Button>}
              <Button variant="secondary" loading={retryBusy} onClick={retry}>Tekrar dene</Button>
              <Link to="/student/lessons"><Button variant="secondary">Açık derslere bak</Button></Link>
              <Link to="/student/volunteers"><Button variant="secondary">Birebir ders iste</Button></Link>
            </div>
            <Button variant="ghost" onClick={onReset}>Yeni soru sor</Button>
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
      <blockquote className="mt-4 whitespace-pre-line rounded-lg bg-stone-50 p-4 text-left text-sm text-stone-600">{q.text}</blockquote>
      {q.hasImage && <QuestionPhoto questionId={q.id} className="mx-auto mt-3 max-w-sm" />}
      {(error || retryError) && <div className="mt-4"><Alert>{error ?? retryError}</Alert></div>}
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
