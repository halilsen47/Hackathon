// Puanlama ve şikâyet pencereleri (frontend-guide §7.12, §7.13).
import { useState, type FormEvent } from "react";
import { complaintsApi, ratingsApi } from "../api/endpoints";
import { errorMessage } from "../api/http";
import type { ComplaintReason, PendingRating } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { COMPLAINT_REASONS, complaintReasonLabel, sessionTypeLabel } from "../lib/format";
import { useToast } from "./Toast";
import { Alert, Button, Field, Modal, Select, StarRating, Textarea } from "./ui";

export function RatingDialog({ pending, onDone }: { pending: PendingRating; onDone: (rated: boolean) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complain, setComplain] = useState(false);
  const isVolunteer = user?.roles.includes("Volunteer") ?? false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!score) return;
    setBusy(true);
    setError(null);
    try {
      await ratingsApi.rate(pending.sessionId, {
        score,
        comment: comment.trim() || undefined,
        // Öğrenci rateeId göndermez; eğitmen açık derste öğrenciyi seçer.
        rateeId: isVolunteer && pending.sessionType === "OpenLesson" ? pending.rateeId : undefined,
      });
      toast.show("Değerlendirmen için teşekkürler!", { tone: "success" });
      onDone(true);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (complain) {
    return (
      <ComplaintDialog
        reportedUserId={pending.rateeId}
        reportedName={pending.rateeName}
        sessionId={pending.sessionId}
        onClose={() => setComplain(false)}
      />
    );
  }

  return (
    <Modal title="Oturumu değerlendir" onClose={() => onDone(false)}>
      <form onSubmit={submit} className="space-y-4">
        <div className="text-center">
          <p className="text-sm text-stone-500">{sessionTypeLabel[pending.sessionType]} · {pending.title}</p>
          <p className="mt-1 font-semibold text-stone-900">{pending.rateeName} ile görüşmen nasıldı?</p>
          <div className="mt-3 flex justify-center"><StarRating value={score} onChange={setScore} size="text-4xl" /></div>
        </div>
        <Field label="Yorum (isteğe bağlı)">
          <Textarea maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Neler iyiydi, neler daha iyi olabilirdi?" />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={() => onDone(false)} className="flex-1">Sonra</Button>
          <Button type="submit" loading={busy} disabled={!score} className="flex-1">Gönder</Button>
        </div>
        <button type="button" onClick={() => setComplain(true)} className="w-full text-center text-xs text-stone-500 underline hover:text-rose-700">
          Bir sorun mu yaşadın? Şikâyet et
        </button>
      </form>
    </Modal>
  );
}

export function ComplaintDialog({ reportedUserId, reportedName, sessionId, onClose }: {
  reportedUserId: string; reportedName: string; sessionId?: string | null; onClose: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState<ComplaintReason>("InappropriateLanguage");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await complaintsApi.create({ reportedUserId, sessionId: sessionId ?? null, reason, description: description.trim() || undefined });
      toast.show("Şikâyetin alındı, ekibimiz inceleyecek.", { tone: "success" });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Şikâyet et: ${reportedName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Neden">
          <Select value={reason} onChange={(e) => setReason(e.target.value as ComplaintReason)}>
            {COMPLAINT_REASONS.map((r) => <option key={r} value={r}>{complaintReasonLabel[r]}</option>)}
          </Select>
        </Field>
        <Field label="Açıklama (isteğe bağlı)">
          <Textarea maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ne oldu? Kısaca anlat." />
        </Field>
        <p className="text-xs text-stone-500">Şikâyetini yalnızca yöneticiler görür. Karşı tarafa adın gösterilmez.</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Vazgeç</Button>
          <Button type="submit" variant="danger" loading={busy} className="flex-1">Gönder</Button>
        </div>
      </form>
    </Modal>
  );
}
