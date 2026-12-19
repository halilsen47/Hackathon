// Birebir özel ders / mentorluk randevusu (frontend-guide §7.6): istek formu, karşı teklif pazarlığı, randevular.
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { privateRequestsApi } from "../api/endpoints";
import { ApiError, errorMessage, parseUtc } from "../api/http";
import type { Availability, DayOfWeek, EducationLevel, Expertise, ExpertiseKind, PrivateRequest, Proposal } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ComplaintDialog } from "../components/Dialogs";
import { useToast } from "../components/Toast";
import { AvailabilityList } from "../components/VolunteerSummary";
import {
  Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Tabs, Textarea,
} from "../components/ui";
import { cx } from "../lib/cx";
import {
  DAYS, dayLabel, defaultSlot, durationLabel, formatSlot, levelLabel, localInputToUtc, minutesUntil, requestStatusLabel,
  utcToLocalInput,
} from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { useTopics } from "../lib/useCurriculum";
import { useHubEvent } from "../realtime/RealtimeContext";

const DURATIONS = [15, 30, 45, 60, 90, 120];

/** Haftalık müsaitlikten, en az 30 dk sonrasına düşen ilk 4 somut saat önerisi ("Pzt 19:00"). */
function nextSlots(availability: Availability[]): { label: string; value: string }[] {
  const out: { date: Date; label: string }[] = [];
  const now = Date.now() + 30 * 60000;
  for (let add = 0; add < 14 && out.length < 8; add++) {
    const d = new Date();
    d.setDate(d.getDate() + add);
    const day = DAYS[(d.getDay() + 6) % 7] as DayOfWeek; // JS: Pazar=0
    for (const a of availability.filter((x) => x.dayOfWeek === day)) {
      const [h, m] = a.startTime.split(":").map(Number);
      const slot = new Date(d);
      slot.setHours(h, m, 0, 0);
      if (slot.getTime() >= now) out.push({ date: slot, label: `${dayLabel[day].slice(0, 3)} ${slot.getDate()}.${slot.getMonth() + 1} ${a.startTime.slice(0, 5)}` });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 4)
    .map((o) => ({ label: o.label, value: utcToLocalInput(o.date) }));
}

// ======================= İstek formu (gönüllü profili ve kariyer mentorundan açılır)
export interface RequestTarget {
  userId: string; fullName: string; expertises: Expertise[]; availability: Availability[];
}

export function RequestDialog({ target, kind: initialKind, onClose }: { target: RequestTarget; kind?: ExpertiseKind; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const curriculum = target.expertises.filter((e) => e.kind === "Curriculum" && e.level && e.subject);
  const hasMentorship = target.expertises.some((e) => e.kind === "Mentorship");
  const kinds: ExpertiseKind[] = [...(curriculum.length ? ["Curriculum" as const] : []), ...(hasMentorship ? ["Mentorship" as const] : [])];
  const [kind, setKind] = useState<ExpertiseKind>(initialKind && kinds.includes(initialKind) ? initialKind : kinds[0] ?? "Curriculum");
  const subjects = [...new Map(curriculum.map((e) => [`${e.level}|${e.subject}`, e])).values()];
  const [exp, setExp] = useState(subjects[0] ? `${subjects[0].level}|${subjects[0].subject}` : "");
  const [level, subject] = exp ? (exp.split("|") as [EducationLevel, string]) : [undefined, undefined];
  const topics = useTopics(kind === "Curriculum" ? level : undefined, kind === "Curriculum" ? subject : undefined);
  const [topicCode, setTopicCode] = useState("");
  const [message, setMessage] = useState("");
  const slots = useMemo(() => nextSlots(target.availability), [target.availability]);
  const [startsAt, setStartsAt] = useState(() => slots[0]?.value ?? defaultSlot(24 * 60));
  const [duration, setDuration] = useState(45);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const fe = (n: string) => (error instanceof ApiError ? error.field(n) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await privateRequestsApi.create({
        volunteerId: target.userId, kind,
        topicCode: kind === "Curriculum" ? topicCode : null,
        message: message.trim(), startsAt: localInputToUtc(startsAt), durationMinutes: duration,
        note: note.trim() || undefined,
      });
      toast.show("İsteğin gönderildi, gönüllünün yanıtı bekleniyor.", { tone: "success", action: { label: "İsteklerim", onClick: () => navigate("/student/requests") } });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err : errorMessage(err));
      setBusy(false);
    }
  }

  if (!kinds.length) {
    return <Modal title="Birebir istek" onClose={onClose}><Alert tone="amber">Bu gönüllünün henüz istek alabileceği bir yetkinliği yok.</Alert></Modal>;
  }

  return (
    <Modal title={`${target.fullName} · ${kind === "Mentorship" ? "Mentorluk görüşmesi iste" : "Birebir ders iste"}`} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-5 md:grid-cols-[1fr_14rem]">
        <div className="space-y-4">
          {kinds.length > 1 && (
            <div className="grid grid-cols-2 gap-2">
              {kinds.map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={cx("rounded-lg px-3 py-2 text-sm font-medium ring-1", kind === k ? "bg-brand-50 text-brand-800 ring-2 ring-brand-600" : "ring-stone-300 hover:bg-stone-50")}>
                  {k === "Curriculum" ? "Ders anlatımı" : "Mentorluk görüşmesi"}
                </button>
              ))}
            </div>
          )}
          {kind === "Curriculum" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Kademe ve ders">
                <Select value={exp} onChange={(e) => { setExp(e.target.value); setTopicCode(""); }}>
                  {subjects.map((s) => <option key={`${s.level}|${s.subject}`} value={`${s.level}|${s.subject}`}>{levelLabel[s.level!]} · {s.subject}</option>)}
                </Select>
              </Field>
              <Field label="Konu" error={fe("TopicCode")}>
                <Select required value={topicCode} onChange={(e) => setTopicCode(e.target.value)}>
                  <option value="">Konu seçin</option>
                  {topics.map((t) => <option key={t.code} value={t.code}>{t.grade}. sınıf · {t.topic}</option>)}
                </Select>
              </Field>
            </div>
          )}
          <Field label={kind === "Mentorship" ? "Ne konuşmak istiyorsun?" : "Neyi anlamadın?"} error={fe("Message")} hint="En az 10 karakter">
            <Textarea required minLength={10} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder={kind === "Mentorship" ? "Örn. Bilgisayar mühendisliği düşünüyorum, bölümü ve iş hayatını sormak istiyorum." : "Örn. Köklü sayılarda sadeleştirmeyi anlamadım."} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Field label="Tarih ve saat" error={fe("StartsAt")} hint="En az 30 dk sonrası">
              <Input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </Field>
            <Field label="Süre" error={fe("DurationMinutes")}>
              <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATIONS.map((d) => <option key={d} value={d}>{d} dk</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Not (isteğe bağlı)" error={fe("Note")}>
            <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. Akşam saatleri bana daha uygun." />
          </Field>
          {error && <Alert>{typeof error === "string" ? error : errorMessage(error)}</Alert>}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Vazgeç</Button>
            <Button type="submit" loading={busy} disabled={kind === "Curriculum" && !topicCode} className="flex-1">İsteği gönder</Button>
          </div>
        </div>
        <aside className="rounded-xl bg-stone-50 p-4 text-sm">
          <p className="mb-2 font-semibold text-stone-700">Müsait olduğu saatler</p>
          <AvailabilityList items={target.availability} />
          {slots.length > 0 && (
            <>
              <p className="mb-1 mt-4 text-xs font-semibold text-stone-500">Hızlı seç</p>
              <div className="flex flex-wrap gap-1.5">
                {slots.map((s) => (
                  <button key={s.value} type="button" onClick={() => setStartsAt(s.value)}
                    className={cx("rounded-full px-2.5 py-1 text-xs ring-1", startsAt === s.value ? "bg-brand-700 text-white ring-brand-700" : "bg-white ring-stone-300 hover:bg-stone-100")}>
                    {s.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </aside>
      </form>
    </Modal>
  );
}

// ======================= İsteklerim / Gelen istekler
type Tab = "pending" | "appointments" | "history";

function tabOf(r: PrivateRequest): Tab {
  if (r.status === "AwaitingVolunteer" || r.status === "AwaitingStudent") return "pending";
  if (r.status === "Accepted" && r.session && (r.session.status === "Scheduled" || r.session.status === "Live")) return "appointments";
  return "history";
}

export function RequestsPage() {
  const { user } = useAuth();
  const isStudent = user?.roles.includes("Student") ?? false;
  const [tab, setTab] = useState<Tab>("pending");
  const list = useAsync(() => privateRequestsApi.mine(), []);
  useHubEvent("privateRequestUpdated", (r) => {
    list.setData((d) => {
      if (!d) return d;
      return d.some((x) => x.id === r.id) ? d.map((x) => (x.id === r.id ? r : x)) : [r, ...d];
    });
  });
  useHubEvent("reconnected", () => void list.reload());

  const replace = (r: PrivateRequest) => list.setData((d) => d && d.map((x) => (x.id === r.id ? r : x)));
  const groups = { pending: [] as PrivateRequest[], appointments: [] as PrivateRequest[], history: [] as PrivateRequest[] };
  for (const r of list.data ?? []) groups[tabOf(r)].push(r);
  groups.appointments.sort((a, b) => parseUtc(a.session!.startsAt).getTime() - parseUtc(b.session!.startsAt).getTime());
  const myTurn = groups.pending.filter((r) => r.isMyTurn).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={isStudent ? "İsteklerim" : "Gelen istekler"}
        subtitle={isStudent ? "Gönüllülere gönderdiğin birebir ders ve mentorluk istekleri." : "Öğrencilerin senden istediği birebir ders ve mentorluk görüşmeleri."}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "pending", label: <>Bekleyenler {myTurn > 0 && <span className="ml-1 rounded-full bg-rose-600 px-1.5 text-xs text-white">{myTurn}</span>}</> },
          { id: "appointments", label: `Randevular (${groups.appointments.length})` },
          { id: "history", label: "Geçmiş" },
        ]}
      />
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data && !groups[tab].length && (
        <EmptyState title={tab === "pending" ? "Bekleyen istek yok" : tab === "appointments" ? "Randevu yok" : "Geçmiş boş"}>
          {isStudent && tab === "pending" && <>Gönüllüler sayfasından birinin profiline girip <b>Birebir ders iste</b> diyebilirsin.</>}
        </EmptyState>
      )}
      <div className="space-y-4">
        {groups[tab].map((r) => <RequestCard key={r.id} r={r} isStudent={isStudent} onChange={replace} />)}
      </div>
    </div>
  );
}

function ProposalLine({ p, isStudent, current }: { p: Proposal; isStudent: boolean; current?: boolean }) {
  const mine = (p.proposedBy === "Student") === isStudent;
  return (
    <div className={cx("flex", mine ? "justify-end" : "justify-start")}>
      <div className={cx("max-w-[85%] rounded-2xl px-3 py-2 text-sm", mine ? "bg-brand-50 text-brand-900" : "bg-stone-100 text-stone-800", current && "ring-2 ring-brand-600")}>
        <span className="font-semibold">{p.proposedBy === "Student" ? "Öğrenci" : "Gönüllü"}:</span> {formatSlot(p.startsAt)} ({durationLabel(p.startsAt, p.endsAt)})
        {!p.withinAvailability && <Badge tone="amber">Müsait saatleri dışında</Badge>}
        {p.note && <span className="block text-xs text-stone-600">“{p.note}”</span>}
      </div>
    </div>
  );
}

function RequestCard({ r, isStudent, onChange }: { r: PrivateRequest; isStudent: boolean; onChange: (r: PrivateRequest) => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [counter, setCounter] = useState(false);
  const [complain, setComplain] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  async function act(name: string, fn: () => Promise<PrivateRequest>, ok?: string, then?: (r: PrivateRequest) => void) {
    setBusy(name);
    try {
      const updated = await fn();
      onChange(updated);
      if (ok) toast.show(ok, { tone: "success" });
      then?.(updated);
    } catch (err) {
      toast.show(errorMessage(err), { tone: "error" });
    } finally {
      setBusy(null);
    }
  }
  const askNote = (q: string) => window.prompt(q) ?? undefined;

  const other = isStudent
    ? <><b>{r.volunteerName}</b> <span className="text-stone-500">· {r.volunteerDepartment}</span></>
    : <><b>{r.studentName}</b> <span className="text-stone-500">· {[r.studentLevel && levelLabel[r.studentLevel], r.studentGrade && `${r.studentGrade}. sınıf`].filter(Boolean).join(" ")}</span></>;
  const pending = r.status === "AwaitingVolunteer" || r.status === "AwaitingStudent";
  const s = r.session;
  const appointment = r.status === "Accepted" && s && (s.status === "Scheduled" || s.status === "Live");

  return (
    <Card className={cx("p-5", r.isMyTurn && "ring-2 ring-amber-400")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p>{other}</p>
          <p className="mt-0.5 text-sm text-stone-600">
            {r.kind === "Mentorship" ? "Mentorluk görüşmesi" : <>Ders: {r.topicName ?? r.subject}</>}
          </p>
        </div>
        <StatusBadge value={requestStatusLabel[r.status]} />
      </div>
      <p className="mt-3 rounded-lg bg-stone-50 p-3 text-sm text-stone-700">{r.message}</p>

      {appointment ? (
        <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm">
          <p className="font-semibold text-emerald-900">🗓 {formatSlot(s.startsAt)} · {durationLabel(s.startsAt, s.endsAt)}</p>
          <p className="text-emerald-800">{s.status === "Live" ? "Görüşme şu an canlı." : `Başlamasına ${Math.max(0, Math.round(minutesUntil(s.startsAt)))} dk var.`}</p>
          {s.captionsEnabled && <Badge tone="amber">Altyazılı</Badge>}
        </div>
      ) : (
        <div className="mt-3 text-sm">
          <p className="text-xs font-semibold text-stone-500">Geçerli öneri</p>
          <ProposalLine p={r.currentProposal} isStudent={isStudent} current />
        </div>
      )}

      {r.proposals.length > 1 && (
        <div className="mt-2">
          <button onClick={() => setShowHistory((v) => !v)} className="text-xs font-medium text-brand-700 hover:underline">
            {showHistory ? "Pazarlık geçmişini gizle" : `Pazarlık geçmişi (${r.proposals.length} öneri)`}
          </button>
          {showHistory && <div className="mt-2 space-y-1.5">{r.proposals.map((p) => <ProposalLine key={p.id} p={p} isStudent={isStudent} />)}</div>}
        </div>
      )}

      {pending && !r.isMyTurn && <p className="mt-3 text-sm text-stone-500">Karşı tarafın yanıtı bekleniyor.</p>}

      {counter && (
        <CounterForm
          initial={r.currentProposal}
          onCancel={() => setCounter(false)}
          onSubmit={(body) => act("counter", () => privateRequestsApi.counter(r.id, body), "Yeni saat önerildi.", () => setCounter(false))}
          busy={busy === "counter"}
        />
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {pending && r.isMyTurn && !counter && (
          <>
            <Button loading={busy === "accept"} onClick={() => act("accept", () => privateRequestsApi.accept(r.id), "Randevu oluştu.")}>Kabul et</Button>
            <Button variant="secondary" onClick={() => setCounter(true)}>Başka saat öner</Button>
            {!isStudent && (
              <Button variant="ghost" loading={busy === "reject"} onClick={() => {
                const note = askNote("İstek reddedilsin mi? İsterseniz bir not yazın:");
                if (note !== undefined) void act("reject", () => privateRequestsApi.reject(r.id, note || undefined), "İstek reddedildi.");
              }}>Reddet</Button>
            )}
          </>
        )}
        {isStudent && pending && (
          <Button variant="ghost" loading={busy === "cancel"} onClick={() => { if (window.confirm("İstek geri çekilsin mi?")) void act("cancel", () => privateRequestsApi.cancel(r.id), "İstek geri çekildi."); }}>İsteği geri çek</Button>
        )}
        {appointment && s.status === "Scheduled" && !isStudent && (
          <Button disabled={minutesUntil(s.startsAt) > 15} loading={busy === "start"}
            onClick={() => act("start", () => privateRequestsApi.start(r.id), undefined, (u) => u.session && navigate(`/session/${u.session.sessionId}`))}>
            {minutesUntil(s.startsAt) > 15 ? "15 dk kala başlatılabilir" : "Başlat"}
          </Button>
        )}
        {appointment && s.status === "Live" && (
          <>
            <Button onClick={() => navigate(`/session/${s.sessionId}`)}>{isStudent ? "Görüşmeye katıl" : "Odaya gir"}</Button>
            {!isStudent && <Button variant="secondary" loading={busy === "complete"} onClick={() => act("complete", () => privateRequestsApi.complete(r.id), "Randevu bitirildi.")}>Bitir</Button>}
          </>
        )}
        {appointment && s.status === "Scheduled" && (
          <Button variant="ghost" loading={busy === "cancel"} onClick={() => {
            const note = askNote("Randevu iptal edilsin mi? İsterseniz bir not yazın:");
            if (note !== undefined) void act("cancel", () => privateRequestsApi.cancel(r.id, note || undefined), "Randevu iptal edildi.");
          }}>Randevuyu iptal et</Button>
        )}
        <button onClick={() => setComplain(true)} className="ml-auto text-xs text-stone-400 hover:text-rose-600">Şikâyet et</button>
      </div>

      {complain && (
        <ComplaintDialog
          reportedUserId={isStudent ? r.volunteerId : r.studentId}
          reportedName={isStudent ? r.volunteerName : r.studentName}
          sessionId={r.session?.sessionId ?? null}
          onClose={() => setComplain(false)}
        />
      )}
    </Card>
  );
}

function CounterForm({ initial, onSubmit, onCancel, busy }: {
  initial: Proposal; busy: boolean; onCancel: () => void;
  onSubmit: (body: { startsAt: string; durationMinutes: number; note?: string }) => void;
}) {
  const start = parseUtc(initial.startsAt);
  const [startsAt, setStartsAt] = useState(() => utcToLocalInput(new Date(Math.max(start.getTime(), Date.now() + 60 * 60000))));
  const initialDuration = Math.round((parseUtc(initial.endsAt).getTime() - start.getTime()) / 60000);
  const [duration, setDuration] = useState(DURATIONS.includes(initialDuration) ? initialDuration : 45);
  const [note, setNote] = useState("");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit({ startsAt: localInputToUtc(startsAt), durationMinutes: duration, note: note.trim() || undefined }); }}
      className="mt-3 grid gap-3 rounded-lg bg-stone-50 p-3 sm:grid-cols-[1fr_7rem]"
    >
      <Field label="Yeni saat"><Input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></Field>
      <Field label="Süre">
        <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{DURATIONS.map((d) => <option key={d} value={d}>{d} dk</option>)}</Select>
      </Field>
      <Field label="Not (isteğe bağlı)" className="sm:col-span-2">
        <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. 19:00'da dersim var, 21:00 olur mu?" />
      </Field>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button>
        <Button type="submit" loading={busy}>Öneriyi gönder</Button>
      </div>
    </form>
  );
}
