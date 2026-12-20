// Fotoğrafla soru çöz: öğrenci sorunun fotoğrafını çeker, yapay zeka okuyup adım adım çözer.
// Okunan metin yanlışsa öğrenci düzeltip tekrar çözdürebilir; istersen gönüllü eğitmene sorabilir.
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { solverApi, type SolveResult } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/http";
import { Markdown } from "../../components/Markdown";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Textarea } from "../../components/ui";
import { cx } from "../../lib/cx";
import { ImageReadError, resizeImage } from "../../lib/resizeImage";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const TEXT_MAX = 2000; // soru oluşturma uç noktasının sınırı

function solveError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return "Fotoğraf çok büyük. Daha küçük bir fotoğraf deneyin.";
    if (err.status === 400) return err.field("image") ?? err.field("text") ?? "Fotoğraf okunamadı ya da bozuk. Başka bir fotoğraf deneyin.";
    if (err.status === 429) return err.retryAfter
      ? `Dakikada en fazla 5 çözüm isteyebilirsin. ${err.retryAfter} saniye sonra tekrar dene.`
      : "Dakikada en fazla 5 çözüm isteyebilirsin. Biraz bekleyip tekrar dene.";
  }
  return errorMessage(err);
}

export function SolvePage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"photo" | "text" | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SolveResult | null>(null);
  const [edited, setEdited] = useState("");

  // Önizleme adresini temizle.
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  // Uzun sürebilir (10-30 sn): geçen süreyi göster.
  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) { setError("Lütfen bir fotoğraf seçin."); return; }
    setPreparing(true);
    try {
      const blob = await resizeImage(file); // uzun kenar ≤1600 px, JPEG
      if (blob.size > MAX_BYTES) { setError("Fotoğraf küçültüldükten sonra bile 5 MB'den büyük. Başka bir fotoğraf deneyin."); return; }
      if (!ACCEPTED.includes(blob.type)) { setError("Bu fotoğraf biçimi desteklenmiyor."); return; }
      setImage({ blob, url: URL.createObjectURL(blob) });
      setResult(null);
    } catch (err) {
      setError(err instanceof ImageReadError ? err.message : "Fotoğraf işlenemedi.");
    } finally {
      setPreparing(false);
    }
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => { void pick(e.target.files?.[0]); e.target.value = ""; };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); void pick(e.dataTransfer.files?.[0]); };

  async function solve(kind: "photo" | "text", e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const r = kind === "photo"
        ? await solverApi.photo(image!.blob, note.trim() || undefined)
        : await solverApi.text(edited.trim());
      setResult(r);
      setEdited(r.recognizedText);
    } catch (err) {
      setError(solveError(err));
    } finally {
      setBusy(null);
    }
  }

  function askVolunteer() {
    const text = (edited.trim() || result?.recognizedText || "").slice(0, TEXT_MAX);
    navigate("/student", { state: { prefill: text } });
  }

  function reset() {
    setImage(null);
    setResult(null);
    setEdited("");
    setNote("");
    setError(null);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Fotoğrafla soru çöz"
        subtitle="Takıldığın sorunun fotoğrafını çek; yapay zeka okuyup adım adım çözsün."
        actions={(image || result) && !busy && <Button variant="ghost" onClick={reset}>Yeni soru</Button>}
      />
      <div className="mb-5"><Alert tone="sky">Fotoğrafın çözüm için yapay zeka servisine gönderilir; yüzünü veya kişisel bilgilerini içeren fotoğraf yükleme.</Alert></div>

      {/* Gizli dosya seçiciler: biri galeri/dosya, biri telefonda doğrudan arka kamera */}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />

      {!result && (
        <Card>
          <form onSubmit={(e) => solve("photo", e)} className="space-y-4">
            {image ? (
              <div className="relative overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-200">
                <img src={image.url} alt="Seçilen soru fotoğrafı" className="mx-auto max-h-[28rem] w-auto object-contain" />
                {!busy && (
                  <button type="button" onClick={() => inputRef.current?.click()} className="absolute right-3 top-3 rounded-lg bg-white/90 px-3 py-1.5 text-sm font-medium shadow hover:bg-white">
                    Değiştir
                  </button>
                )}
              </div>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cx("flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors", dragging ? "border-brand-600 bg-brand-50" : "border-stone-300")}
              >
                <div className="text-5xl" aria-hidden>📷</div>
                <p className="mt-3 font-semibold text-stone-800">{preparing ? "Fotoğraf hazırlanıyor…" : "Sorunun fotoğrafını ekle"}</p>
                <p className="mt-1 text-sm text-stone-500">Soru net ve tek başına görünsün; ışık iyi olsun.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button type="button" onClick={() => cameraRef.current?.click()} disabled={preparing}>Fotoğraf çek</Button>
                  <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={preparing}>Galeriden seç</Button>
                </div>
                <p className="mt-3 hidden text-xs text-stone-400 sm:block">Bilgisayarda fotoğrafı buraya sürükleyip bırakabilirsin.</p>
              </div>
            )}
            {image && (
              <Field label="Not (isteğe bağlı)" hint="Örn. Sadece 3. soru, ya da şıklı mı çözülsün">
                <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={!!busy} />
              </Field>
            )}
            {error && <Alert>{error}</Alert>}
            {image && (
              <Button type="submit" loading={busy === "photo"} disabled={!!busy} className="w-full py-3 text-base">
                {busy === "photo" ? "Çözülüyor…" : "Çöz"}
              </Button>
            )}
            {busy === "photo" && <SolvingHint elapsed={elapsed} />}
          </form>
        </Card>
      )}

      {result && (
        <div className="space-y-4">
          {result.isMock && <Alert tone="amber">Örnek cevap: çözüm servisi henüz hazır değil (yalnızca geliştirmede görünür).</Alert>}
          <Card>
            <form onSubmit={(e) => solve("text", e)} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-stone-900">Okunan soru</h2>
                {result.subject && <Badge tone="brand">{result.subject}</Badge>}
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <Textarea aria-label="Okunan soru" maxLength={TEXT_MAX} value={edited} onChange={(e) => setEdited(e.target.value)} disabled={!!busy} className="min-h-28" />
                {image && <img src={image.url} alt="Gönderilen fotoğraf" className="hidden max-h-36 w-full rounded-lg object-cover ring-1 ring-stone-200 sm:block" />}
              </div>
              <p className="text-xs text-stone-500">Yanlış okunduysa düzelt ve tekrar çözdür.</p>
              <Button type="submit" variant="secondary" loading={busy === "text"} disabled={!!busy || !edited.trim() || edited.trim() === result.recognizedText.trim()}>
                Düzelttim, tekrar çöz
              </Button>
              {busy === "text" && <SolvingHint elapsed={elapsed} />}
              {error && <Alert>{error}</Alert>}
            </form>
          </Card>

          <Card className={cx(busy && "opacity-60")}>
            {!result.confident && (
              <div className="mb-4"><Alert tone="amber">⚠️ Yapay zeka bu çözümden emin değil. Sonucu kontrol et ya da bir gönüllü eğitmene sor.</Alert></div>
            )}
            <p className="text-sm font-semibold text-stone-500">Cevap</p>
            <div className="mt-1 rounded-xl bg-emerald-50 px-4 py-3 text-lg font-semibold text-emerald-900 ring-1 ring-emerald-200">
              <Markdown>{result.answer}</Markdown>
            </div>
            <p className="mt-5 text-sm font-semibold text-stone-500">Adım adım çözüm</p>
            <div className="mt-2"><Markdown>{result.explanation}</Markdown></div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
              <p className="text-xs text-stone-500">Bu çözüm yapay zeka tarafından üretildi, hatalı olabilir.</p>
              <Button onClick={askVolunteer} disabled={!!busy}>Gönüllü eğitmene sor</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function SolvingHint({ elapsed }: { elapsed: number }) {
  return (
    <div className="flex items-center justify-center gap-3 text-sm text-stone-500" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-brand-600 border-r-transparent" />
      <span>
        Yapay zeka soruyu çözüyor… <span className="tabular-nums">{elapsed} sn</span>
        {elapsed >= 8 && <span className="block text-xs">Bu işlem 30 saniyeyi bulabilir, sayfadan ayrılma.</span>}
      </span>
    </div>
  );
}
