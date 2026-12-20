import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authApi } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/http";
import type { AuthResponse, AvailabilityInput, EducationLevel, ExpertiseInput } from "../../api/types";
import { homePathFor, useAuth } from "../../auth/AuthContext";
import { AvailabilityEditor, ExpertiseEditor } from "../../components/VolunteerFields";
import { cleanExpertises, emptyAvailability, emptyExpertise } from "../../lib/expertise";
import { Alert, Button, Card, Checkbox, Field, Input, Select, Textarea } from "../../components/ui";
import { cx } from "../../lib/cx";
import { LEVELS, gradesFor, levelLabel } from "../../lib/format";
import { AuthShell } from "./AuthShell";

type Tab = "student" | "volunteer" | "donor";

const TABS: { id: Tab; label: string; desc: string }[] = [
  { id: "student", label: "Öğrenci", desc: "Soru sor, eğitmenlerle görüş." },
  { id: "volunteer", label: "Gönüllü", desc: "Ders anlat ya da mentorluk yap." },
  { id: "donor", label: "Bağışçı", desc: "Öğrencilerin ihtiyaçlarını karşıla." },
];

/** Kayıt formlarının ortak durumu: gönderim, hata ve başarılı girişte yönlendirme. */
function useSubmit() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(call: () => Promise<AuthResponse>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await call();
      signIn(res);
      navigate(homePathFor(res.user), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err);
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, message, fe: (name: string) => error?.field(name), error };
}

function AccountFields({ v, set, fe }: {
  v: { fullName: string; email: string; password: string };
  set: (patch: Partial<{ fullName: string; email: string; password: string }>) => void;
  fe: (name: string) => string | undefined;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Ad soyad" error={fe("FullName")} className="sm:col-span-2">
        <Input required autoComplete="name" value={v.fullName} onChange={(e) => set({ fullName: e.target.value })} />
      </Field>
      <Field label="E-posta" error={fe("Email")}>
        <Input type="email" required autoComplete="email" value={v.email} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field label="Şifre" error={fe("Password")} hint="En az 8 karakter">
        <Input type="password" required minLength={8} autoComplete="new-password" value={v.password} onChange={(e) => set({ password: e.target.value })} />
      </Field>
    </div>
  );
}

function FormFooter({ busy, message, children }: { busy: boolean; message: string | null; children: ReactNode }) {
  return (
    <>
      {message && <Alert>{message}</Alert>}
      <Button type="submit" loading={busy} className="w-full">{children}</Button>
    </>
  );
}

function StudentForm() {
  const { run, busy, message, fe } = useSubmit();
  const [v, setV] = useState({
    fullName: "", email: "", password: "",
    level: "Ortaokul" as EducationLevel, grade: 5, city: "", interests: "", needsCaptions: false,
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => authApi.registerStudent({
      fullName: v.fullName.trim(), email: v.email.trim(), password: v.password,
      level: v.level, grade: v.grade,
      city: v.city.trim() || undefined, interests: v.interests.trim() || undefined,
      needsCaptions: v.needsCaptions,
    }));
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AccountFields v={v} set={set} fe={fe} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Kademe" error={fe("Level")}>
          <Select value={v.level} onChange={(e) => {
            const level = e.target.value as EducationLevel;
            set({ level, grade: gradesFor(level)[0] }); // sınıf kademeyle uyumlu kalsın
          }}>
            {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
          </Select>
        </Field>
        <Field label="Sınıf" error={fe("Grade")}>
          <Select value={v.grade} onChange={(e) => set({ grade: Number(e.target.value) })}>
            {gradesFor(v.level).map((g) => <option key={g} value={g}>{g}. sınıf</option>)}
          </Select>
        </Field>
        <Field label="Şehir (isteğe bağlı)" error={fe("City")}>
          <Input value={v.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
      </div>
      <Field label="İlgi alanların ve hedeflerin (isteğe bağlı)" error={fe("Interests")} hint="Mentorluk önerileri için kullanılır.">
        <Textarea value={v.interests} onChange={(e) => set({ interests: e.target.value })} placeholder="Örn. Bilgisayar mühendisliği düşünüyorum ama emin değilim." />
      </Field>
      <div className="rounded-xl bg-sky-50 p-4">
        <Checkbox
          checked={v.needsCaptions}
          onChange={(e) => set({ needsCaptions: e.target.checked })}
          label={<><b>Duyma engelim var, altyazı istiyorum.</b> Derslerde canlı altyazı otomatik açılır ve eğitmen bilgilendirilir.</>}
        />
      </div>
      <FormFooter busy={busy} message={message}>Öğrenci olarak kayıt ol</FormFooter>
    </form>
  );
}

function VolunteerForm() {
  const { run, busy, message, fe, error } = useSubmit();
  const [v, setV] = useState({
    fullName: "", email: "", password: "",
    university: "", department: "", occupation: "", bio: "",
  });
  const [expertises, setExpertises] = useState<ExpertiseInput[]>([emptyExpertise()]);
  const [availability, setAvailability] = useState<AvailabilityInput[]>([emptyAvailability()]);
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => authApi.registerVolunteer({
      fullName: v.fullName.trim(), email: v.email.trim(), password: v.password,
      university: v.university.trim() || undefined, department: v.department.trim(),
      occupation: v.occupation.trim() || undefined, bio: v.bio.trim() || undefined,
      expertises: cleanExpertises(expertises),
      availability,
    }));
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Alert tone="sky">Başvurunuz yönetici onayından sonra aktif olur. O zamana kadar profilinizi düzenleyebilirsiniz.</Alert>
      <AccountFields v={v} set={set} fe={fe} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Okuduğunuz / mezun olduğunuz bölüm" error={fe("Department")}>
          <Input required value={v.department} onChange={(e) => set({ department: e.target.value })} placeholder="Örn. Matematik Öğretmenliği" />
        </Field>
        <Field label="Üniversite (isteğe bağlı)" error={fe("University")}>
          <Input value={v.university} onChange={(e) => set({ university: e.target.value })} />
        </Field>
        <Field label="Meslek (isteğe bağlı)" error={fe("Occupation")} className="sm:col-span-2">
          <Input value={v.occupation} onChange={(e) => set({ occupation: e.target.value })} placeholder="Örn. Yazılım mühendisi" />
        </Field>
        <Field label="Kısaca kendinizden bahsedin (isteğe bağlı)" error={fe("Bio")} hint="Kendinizi ve nasıl anlattığınızı birkaç cümleyle yazın; yapay zeka eşleştirmesi bunu da kullanır." className="sm:col-span-2">
          <Textarea value={v.bio} onChange={(e) => set({ bio: e.target.value })} />
        </Field>
      </div>
      <ExpertiseEditor value={expertises} onChange={setExpertises} errors={error?.fieldsStartingWith("Expertises")} />
      <AvailabilityEditor value={availability} onChange={setAvailability} errors={error?.fieldsStartingWith("Availability")} />
      <FormFooter busy={busy} message={message}>Gönüllü başvurusu yap</FormFooter>
    </form>
  );
}

function DonorForm() {
  const { run, busy, message, fe } = useSubmit();
  const [v, setV] = useState({ fullName: "", email: "", password: "" });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => authApi.registerDonor({ fullName: v.fullName.trim(), email: v.email.trim(), password: v.password }));
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AccountFields v={v} set={set} fe={fe} />
      <FormFooter busy={busy} message={message}>Bağışçı olarak kayıt ol</FormFooter>
    </form>
  );
}

const TAB_FOR_ROLE: Record<string, Tab> = { Student: "student", Volunteer: "volunteer", Donor: "donor" };

export function RegisterPage() {
  // Tanıtım sayfasındaki "Gönüllü ol / Bağışçı ol" bağlantıları ilgili sekmeyi açar.
  const role = (useLocation().state as { role?: string } | null)?.role;
  const [tab, setTab] = useState<Tab>(TAB_FOR_ROLE[role ?? ""] ?? "student");

  return (
    <AuthShell wide>
      <Card>
        <h1 className="text-xl font-bold text-stone-900">Kayıt ol</h1>
        <div role="tablist" className="mt-4 grid gap-2 sm:grid-cols-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                "rounded-xl p-3 text-left ring-1 transition",
                tab === t.id ? "bg-brand-50 ring-2 ring-brand-600" : "ring-stone-200 hover:bg-stone-50",
              )}
            >
              <span className="block font-semibold text-stone-900">{t.label}</span>
              <span className="block text-xs text-stone-500">{t.desc}</span>
            </button>
          ))}
        </div>
        <div className="mt-6">
          {tab === "student" && <StudentForm />}
          {tab === "volunteer" && <VolunteerForm />}
          {tab === "donor" && <DonorForm />}
        </div>
        <p className="mt-5 text-center text-sm text-stone-600">
          Zaten hesabınız var mı? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Giriş yapın</Link>
        </p>
      </Card>
    </AuthShell>
  );
}
