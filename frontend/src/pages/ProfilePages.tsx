// Öğrenci ve gönüllünün kendi profilini düzenlediği sayfalar.
import { useEffect, useState, type FormEvent } from "react";
import { studentApi, volunteerApi } from "../api/endpoints";
import { ApiError, errorMessage } from "../api/http";
import type {
  AvailabilityInput, EducationLevel, ExpertiseInput, StudentProfile, VolunteerProfile,
} from "../api/types";
import { AvailabilityEditor, ExpertiseEditor } from "../components/VolunteerFields";
import { Rating, ReviewList } from "../components/VolunteerSummary";
import { useAuth } from "../auth/AuthContext";
import { useAsync } from "../lib/useAsync";
import { cleanExpertises } from "../lib/expertise";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, PageHeader, Select, Spinner, Textarea } from "../components/ui";
import { LEVELS, approvalLabel, gradesFor, levelLabel } from "../lib/format";

function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: "Değişiklikler kaydedildi." });
    } catch (err) {
      if (err instanceof ApiError) setError(err);
      setMessage({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error, message, fe: (n: string) => error?.field(n) };
}

export function StudentProfilePage() {
  const [p, setP] = useState<StudentProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, busy, message, fe } = useSave();

  useEffect(() => { studentApi.me().then(setP).catch((e) => setLoadError(errorMessage(e))); }, []);

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!p) return <Spinner label="Yükleniyor" />;
  const set = (patch: Partial<StudentProfile>) => setP({ ...p, ...patch });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!p) return;
    void run(async () => setP(await studentApi.update({
      level: p.level, grade: p.grade, city: p.city?.trim() || undefined,
      interests: p.interests?.trim() || undefined, needsCaptions: p.needsCaptions,
    })));
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Profilim" subtitle={`${p.fullName} · ${p.email}`} />
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Kademe" error={fe("Level")}>
              <Select value={p.level} onChange={(e) => { const level = e.target.value as EducationLevel; set({ level, grade: gradesFor(level)[0] }); }}>
                {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
              </Select>
            </Field>
            <Field label="Sınıf" error={fe("Grade")}>
              <Select value={p.grade} onChange={(e) => set({ grade: Number(e.target.value) })}>
                {gradesFor(p.level).map((g) => <option key={g} value={g}>{g}. sınıf</option>)}
              </Select>
            </Field>
            <Field label="Şehir" error={fe("City")}>
              <Input value={p.city ?? ""} onChange={(e) => set({ city: e.target.value })} />
            </Field>
          </div>
          <Field label="İlgi alanların ve hedeflerin" error={fe("Interests")}>
            <Textarea value={p.interests ?? ""} onChange={(e) => set({ interests: e.target.value })} />
          </Field>
          <div className="rounded-xl bg-sky-50 p-4">
            <Checkbox checked={p.needsCaptions} onChange={(e) => set({ needsCaptions: e.target.checked })} label={<b>Derslerde canlı altyazı istiyorum.</b>} />
          </div>
          {message && <Alert tone={message.ok ? "green" : "rose"}>{message.text}</Alert>}
          <Button type="submit" loading={busy}>Kaydet</Button>
        </form>
      </Card>
    </div>
  );
}

export function VolunteerProfilePage() {
  const [p, setP] = useState<VolunteerProfile | null>(null);
  const [form, setForm] = useState({ university: "", department: "", occupation: "", bio: "" });
  const [expertises, setExpertises] = useState<ExpertiseInput[]>([]);
  const [availability, setAvailability] = useState<AvailabilityInput[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, busy, message, fe, error } = useSave();
  const { user } = useAuth();
  const reviews = useAsync(() => (user ? volunteerApi.reviews(user.id, 1, 20) : Promise.resolve(null)), [user?.id]);

  function fill(v: VolunteerProfile) {
    setP(v);
    setForm({ university: v.university ?? "", department: v.department, occupation: v.occupation ?? "", bio: v.bio ?? "" });
    setExpertises(v.expertises.map((e) => ({
      kind: e.kind, level: e.level ?? undefined, subject: e.subject ?? undefined,
      topicCode: e.topicCode ?? undefined, mentorshipField: e.mentorshipField ?? undefined,
    })));
    setAvailability(v.availability.map((a) => ({ dayOfWeek: a.dayOfWeek, startTime: a.startTime.slice(0, 5), endTime: a.endTime.slice(0, 5) })));
  }

  useEffect(() => { volunteerApi.me().then(fill).catch((e) => setLoadError(errorMessage(e))); }, []);

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!p) return <Spinner label="Yükleniyor" />;
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => fill(await volunteerApi.update({
      university: form.university.trim() || undefined, department: form.department.trim(),
      occupation: form.occupation.trim() || undefined, bio: form.bio.trim() || undefined,
      expertises: cleanExpertises(expertises), availability,
    })));
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Profilim"
        subtitle={`${p.fullName} · ${p.email}`}
        actions={<Badge tone={p.approvalStatus === "Approved" ? "green" : "amber"}>{approvalLabel[p.approvalStatus]}</Badge>}
      />
      <Card>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bölüm" error={fe("Department")}>
              <Input required value={form.department} onChange={(e) => set({ department: e.target.value })} />
            </Field>
            <Field label="Üniversite" error={fe("University")}>
              <Input value={form.university} onChange={(e) => set({ university: e.target.value })} />
            </Field>
            <Field label="Meslek" error={fe("Occupation")} className="sm:col-span-2">
              <Input value={form.occupation} onChange={(e) => set({ occupation: e.target.value })} />
            </Field>
            <Field label="Hakkımda" error={fe("Bio")} hint="Kendinizi ve nasıl anlattığınızı birkaç cümleyle yazın; yapay zeka eşleştirmesi bunu da kullanır." className="sm:col-span-2">
              <Textarea value={form.bio} onChange={(e) => set({ bio: e.target.value })} />
            </Field>
          </div>
          <ExpertiseEditor value={expertises} onChange={setExpertises} errors={error?.fieldsStartingWith("Expertises")} />
          <AvailabilityEditor value={availability} onChange={setAvailability} errors={error?.fieldsStartingWith("Availability")} />
          {message && <Alert tone={message.ok ? "green" : "rose"}>{message.text}</Alert>}
          <Button type="submit" loading={busy}>Kaydet</Button>
        </form>
      </Card>
      <Card className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Değerlendirmelerim</h2>
          <Rating avg={p.ratingAverage} count={p.ratingCount} />
        </div>
        <ReviewList data={reviews.data?.items} />
      </Card>
    </div>
  );
}
