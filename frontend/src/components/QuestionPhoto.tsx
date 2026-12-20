// Soru fotoğrafı: GET /api/questions/{id}/image token ister, bu yüzden blob olarak alınıp gösterilir.
// Küçük önizleme; tıklayınca tam ekran açılır.
import { useEffect, useState } from "react";
import { questionApi } from "../api/endpoints";
import { cx } from "../lib/cx";

export function QuestionPhoto({ questionId, className }: { questionId: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    questionApi.image(questionId)
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [questionId]);

  if (failed) return <p className="text-xs text-stone-400">Fotoğraf yüklenemedi.</p>;
  if (!url) return <div className={cx("h-32 animate-pulse rounded-lg bg-stone-100", className)} />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cx("block overflow-hidden rounded-lg ring-1 ring-stone-200 transition hover:ring-brand-500", className)}
        title="Büyütmek için tıkla"
      >
        <img src={url} alt="Soru fotoğrafı" className="max-h-64 w-full bg-stone-50 object-contain" />
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-stone-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Soru fotoğrafı"
          onClick={() => setOpen(false)}
        >
          <img src={url} alt="Soru fotoğrafı (büyük)" className="max-h-full max-w-full rounded-lg bg-white object-contain" />
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-sm font-medium">Kapat</button>
        </div>
      )}
    </>
  );
}
