// Açık dersler (frontend-guide §7.5): öğrenci derslere kaydolur, eğitmen ders açar ve yönetir.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { lessonsApi, volunteerApi, type LessonSearch } from "../api/endpoints";
import { ApiError, errorMessage, parseUtc } from "../api/http";
import type { EducationLevel, Expertise, Lesson } from "../api/types";
import { useToast } from "../components/Toast";
import {
  Alert, Badge, Button, Card, Checkbox, EmptyState, Field, Input, PageHeader, ProgressBar, Select, Spinner,
  StatusBadge, Tabs, Textarea,
} from "../components/ui";
import {
  LEVELS, defaultSlot, durationLabel, formatSlot, levelLabel, localInputToUtc, minutesUntil, sessionStatusLabel,
} from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { useSubjects, useTopics } from "../lib/useCurriculum";
import { useHubEvent } from "../realtime/RealtimeContext";

function LessonCard({ l, children }: { l: Lesson; children?: ReactNode }) {
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-stone-900">{l.title}</h3>
          <p className="text-sm text-stone-500">
            {[l.level && levelLabel[l.level], l.grade && `${l.grade}. sınıf`, l.subject].filter(Boolean).join(" · ")}
          </p>
        </div>
        <StatusBadge value={sessionStatusLabel[l.status]} />
      </div>
      {l.topicName && <p className="mt-2 text-sm"><Badge tone="brand">{l.topicName}</Badge></p>}
      {l.description && <p className="mt-2 line-clamp-3 text-sm text-stone-600">{l.description}</p>}
      <dl className="mt-3 space-y-1 text-sm text-stone-600">
        <div>🗓 {formatSlot(l.startsAt)} · {durationLabel(l.startsAt, l.endsAt)}</div>
        <div>👩‍🏫 {l.volunteerName}{l.volunteerRating > 0 && <span className="text-stone-400"> · ★ {l.volunteerRating.toFixed(1)}</span>}</div>
      </dl>
      <div className="mt-3"><ProgressBar value={l.enrolledCount} max={l.capacity} label={`${l.enrolledCount}/${l.capacity} kişi kayıtlı`} /></div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {l.captionsEnabled && <Badge tone="amber">Altyazılı</Badge>}
        {l.isEnrolled && <Badge tone="green">Kayıtlısın</Badge>}
      </div>
      {children && <div className="mt-auto flex flex-wrap gap-2 pt-4">{children}</div>}
    </Card>
  );
}

// ======================= Öğrenci
export function StudentLessonsPage() {
  const [tab, setTab] = useState<"all" | "mine">("all");
  return (
    <div>
      <PageHeader title="Açık dersler" subtitle="Gönüllülerin herkese açık anlattığı dersler. Kaydol, saati gelince derse gir." />
      <Tabs tabs={[{ id: "all", label: "Tüm dersler" }, { id: "mine", label: "Derslerim" }]} value={tab} onChange={setTab} />
      {tab === "all" ? <AllLessons /> : <MyLessonsStudent />}
    </div>
  );
}

function useEnrollActions(onChange: (l: Lesson) => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function run(id: string, fn: () => Promise<Lesson>, ok: string) {
    setBusy(id);
    try { onChange(await fn()); toast.show(ok, { tone: "success" }); }
    catch (err) { toast.show(errorMessage(err), { tone: "error" }); }
    finally { setBusy(null); }
  }
  return { busy, run };
}

function StudentLessonButtons({ l, busy, run }: { l: Lesson; busy: string | null; run: ReturnType<typeof useEnrollActions>["run"] }) {
  const navigate = useNavigate();
  if (l.status === "Live" && l.isEnrolled) return <Button onClick={() => navigate(`/session/${l.id}`)}>Derse gir</Button>;
  if (l.status !== "Scheduled") return null;
  return l.isEnrolled
    ? <Button variant="secondary" loading={busy === l.id} onClick={() => run(l.id, () => lessonsApi.unenroll(l.id), "Kaydın silindi.")}>Kaydımı sil</Button>
    : <Button loading={busy === l.id} disabled={l.enrolledCount >= l.capacity} onClick={() => run(l.id, () => lessonsApi.enroll(l.id), "Derse kaydoldun!")}>
        {l.enrolledCount >= l.capacity ? "Kontenjan dolu" : "Katıl"}
      </Button>;
}

function AllLessons() {
  const [f, setF] = useState<LessonSearch>({ page: 1, pageSize: 12 });
  const subjects = useSubjects(f.level);
  const list = useAsync(() => lessonsApi.search(f), [JSON.stringify(f)]);
  const { busy, run } = useEnrollActions((l) => list.setData((d) => d && { ...d, items: d.items.map((x) => (x.id === l.id ? l : x)) }));
  useHubEvent("lessonStarted", () => void list.reload());
  useHubEvent("lessonCancelled", () => void list.reload());
  const set = (p: Partial<LessonSearch>) => setF((o) => ({ ...o, ...p, page: p.page ?? 1 }));
  const pages = list.data ? Math.max(1, Math.ceil(list.data.totalCount / list.data.pageSize)) : 1;

  return (
    <>
      <Card className="mb-5 p-4">
        <div className="grid items-end gap-3 sm:grid-cols-3">
          <Field label="Kademe">
            <Select value={f.level ?? ""} onChange={(e) => set({ level: (e.target.value || undefined) as EducationLevel | undefined, subject: undefined })}>
              <option value="">Tümü</option>
              {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
            </Select>
          </Field>
          <Field label="Ders">
            <Select value={f.subject ?? ""} onChange={(e) => set({ subject: e.target.value || undefined })}>
              <option value="">Tümü</option>
              {subjects.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </Field>
          <div className="pb-2"><Checkbox label="Sadece boş yeri olanlar" checked={!!f.onlyAvailable} onChange={(e) => set({ onlyAvailable: e.target.checked || undefined })} /></div>
        </div>
      </Card>
      {list.error && <Alert>{list.error}</Alert>}
      {list.loading && !list.data && <Spinner label="Yükleniyor" />}
      {list.data?.items.length === 0 && <EmptyState title="Yaklaşan ders yok">Filtreleri değiştirmeyi dene.</EmptyState>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.data?.items.map((l) => (
          <LessonCard key={l.id} l={l}><StudentLessonButtons l={l} busy={busy} run={run} /></LessonCard>
        ))}
      </div>
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button variant="ghost" disabled={(f.page ?? 1) <= 1} onClick={() => set({ page: (f.page ?? 1) - 1 })}>← Önceki</Button>
          <span className="text-stone-500">{f.page} / {pages}</span>
          <Button variant="ghost" disabled={(f.page ?? 1) >= pages} onClick={() => set({ page: (f.page ?? 1) + 1 })}>Sonraki →</Button>
        </div>
      )}
    </>
  );
}

function MyLessonsStudent() {
  const list = useAsync(() => lessonsApi.mine(), []);
  const { busy, run } = useEnrollActions(() => void list.reload());
  useHubEvent("lessonStarted", () => void list.reload());
  useHubEvent("lessonCancelled", () => void list.reload());
  if (list.error) return <Alert>{list.error}</Alert>;
  if (!list.data) return <Spinner label="Yükleniyor" />;
  if (!list.data.length) return <EmptyState title="Kayıtlı olduğun ders yok">"Tüm dersler" sekmesinden bir derse katılabilirsin.</EmptyState>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.data.map((l) => <LessonCard key={l.id} l={l}><StudentLessonButtons l={l} busy={busy} run={run} /></LessonCard>)}
    </div>
  );
}

// ======================= Eğitmen
export function VolunteerLessonsPage() {
  const list = useAsync(() => lessonsApi.mine(), []);
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);

  async function act(l: Lesson, kind: "start" | "cancel" | "complete") {
    if (kind === "cancel" && !window.confirm(`"${l.title}" dersi iptal edilsin mi? Kayıtlı öğrencilere bildirim gider.`)) return;
    setBusy(`${kind}${l.id}`);
    try {
      const updated = await lessonsApi[kind](l.id);
      list.setData((d) => d && d.map((x) => (x.id === l.id ? updated : x)));
      if (kind === "start") navigate(`/session/${l.id}`);
      else toast.show(kind === "cancel" ? "Ders iptal edildi." : "Ders bitirildi.", { tone: "success" });
    } catch (err) {
      toast.show(errorMessage(err), { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  const upcoming = (list.data ?? []).filter((l) => l.status === "Scheduled" || l.status === "Live");
  const past = (list.data ?? []).filter((l) => l.status === "Completed" || l.status === "Cancelled");

  return (
    <div>
      <PageHeader
        title="Derslerim"
        subtitle="Müfredattan bir konu seçip herkese açık ders aç. Ders canlıyken anlık soru çağrısı almazsın."
        actions={!creating && <Button onClick={() => setCreating(true)}>+ Ders aç</Button>}
      />
      {creating && (
        <CreateLessonForm
          onCancel={() => setCreating(false)}
          onCreated={(l) => { setCreating(false); list.setData((d) => [l, ...(d ?? [])]); toast.show("Ders açıldı.", { tone: "success" }); }}
        />
      )}
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data && !upcoming.length && !creating && <EmptyState title="Yaklaşan dersin yok">"Ders aç" ile ilk dersini planla.</EmptyState>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {upcoming.map((l) => {
          const startable = minutesUntil(l.startsAt) <= 15;
          return (
            <LessonCard key={l.id} l={l}>
              {l.status === "Live" ? (
                <>
                  <Button onClick={() => navigate(`/session/${l.id}`)}>Derse gir</Button>
                  <Button variant="secondary" loading={busy === `complete${l.id}`} onClick={() => act(l, "complete")}>Dersi bitir</Button>
                </>
              ) : (
                <>
                  <Button disabled={!startable} loading={busy === `start${l.id}`} onClick={() => act(l, "start")}>
                    {startable ? "Başlat" : "15 dk kala açılır"}
                  </Button>
                  <Button variant="ghost" loading={busy === `cancel${l.id}`} onClick={() => act(l, "cancel")}>İptal et</Button>
                </>
              )}
            </LessonCard>
          );
        })}
      </div>
      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-semibold text-stone-700">Geçmiş dersler</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{past.map((l) => <LessonCard key={l.id} l={l} />)}</div>
        </>
      )}
    </div>
  );
}

const DURATIONS = [30, 45, 60, 90, 120];

function CreateLessonForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (l: Lesson) => void }) {
  const [expertises, setExpertises] = useState<Expertise[] | null>(null);
  const [exp, setExp] = useState("");
  const [topicCode, setTopicCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState(() => defaultSlot(24 * 60));
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);

  // Konu yalnızca eğitmenin ders yetkinliklerinden (kademe + ders) seçilebilir.
  useEffect(() => {
    volunteerApi.me().then((p) => {
      const list = p.expertises.filter((e) => e.kind === "Curriculum" && e.level && e.subject);
      setExpertises(list);
      if (list[0]) setExp(`${list[0].level}|${list[0].subject}`);
    }).catch((e) => setError(errorMessage(e)));
  }, []);
  const [level, subject] = exp ? (exp.split("|") as [EducationLevel, string]) : [undefined, undefined];
  const topics = useTopics(level, subject);
  const choices = [...new Map((expertises ?? []).map((e) => [`${e.level}|${e.subject}`, e])).values()];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await lessonsApi.create({
        title: title.trim(), description: description.trim() || undefined, topicCode,
        startsAt: localInputToUtc(startsAt), durationMinutes: duration, capacity,
      }));
    } catch (err) {
      setError(err instanceof ApiError ? err : errorMessage(err));
      setBusy(false);
    }
  }
  const fe = (n: string) => (error instanceof ApiError ? error.field(n) : undefined);

  if (expertises && !choices.length) {
    return <div className="mb-6"><Alert tone="amber">Ders açmak için profilinde en az bir "Ders" yetkinliği (kademe + ders) olmalı.</Alert></div>;
  }

  return (
    <Card className="mb-6">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-semibold text-stone-900">Yeni açık ders</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kademe ve ders">
            <Select value={exp} onChange={(e) => { setExp(e.target.value); setTopicCode(""); }}>
              {choices.map((c) => <option key={`${c.level}|${c.subject}`} value={`${c.level}|${c.subject}`}>{levelLabel[c.level!]} · {c.subject}</option>)}
            </Select>
          </Field>
          <Field label="Konu" error={fe("TopicCode")}>
            <Select required value={topicCode} onChange={(e) => {
              setTopicCode(e.target.value);
              const t = topics.find((x) => x.code === e.target.value);
              if (t && !title) setTitle(`${t.grade}. sınıf ${t.subject}: ${t.topic}`);
            }}>
              <option value="">Konu seçin</option>
              {topics.map((t) => <option key={t.code} value={t.code}>{t.grade}. sınıf · {t.topic}</option>)}
            </Select>
          </Field>
          <Field label="Başlık" error={fe("Title")} className="sm:col-span-2">
            <Input required minLength={5} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Açıklama (isteğe bağlı)" error={fe("Description")} className="sm:col-span-2">
            <Textarea maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Derste neler anlatacaksın, öğrenciler ne hazırlamalı?" />
          </Field>
          <Field label="Tarih ve saat" error={fe("StartsAt")}>
            <Input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Süre" error={fe("DurationMinutes")}>
              <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATIONS.map((d) => <option key={d} value={d}>{d} dk</option>)}
              </Select>
            </Field>
            <Field label="Kontenjan" error={fe("Capacity")}>
              <Input type="number" min={2} max={100} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
            </Field>
          </div>
        </div>
        {error && <Alert>{typeof error === "string" ? error : errorMessage(error)}</Alert>}
        {parseUtc(localInputToUtc(startsAt)).getTime() < Date.now() && <Alert tone="amber">Seçtiğin saat geçmişte.</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button>
          <Button type="submit" loading={busy} disabled={!topicCode}>Dersi aç</Button>
        </div>
      </form>
    </Card>
  );
}
