// Bağış (frontend-guide §7.9): öğrenci ihtiyaç ilanı açar, bağışçı taahhüt verir, öğrenci teslim aldığını onaylar.
// Para, adres ve telefon platformdan geçmez; taahhüt yalnızca kayıttır.
import { useState, type FormEvent } from "react";
import { donationsApi } from "../api/endpoints";
import { ApiError, errorMessage } from "../api/http";
import type { EducationLevel, Need, NeedCategory, Pledge } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import {
  Alert, Button, Card, EmptyState, Field, Input, Modal, PageHeader, ProgressBar, Select, Spinner, StatusBadge, Textarea,
} from "../components/ui";
import {
  LEVELS, NEED_CATEGORIES, formatDateTime, levelLabel, needCategoryLabel, needStatusLabel, pledgeStatusLabel,
} from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { useHubEvent } from "../realtime/RealtimeContext";

const DELIVERY_NOTE = "Teslimat platform dışında, okul veya platform ekibi aracılığıyla ayarlanır.";

function NeedHeader({ n }: { n: Need }) {
  const [label, icon] = needCategoryLabel[n.category];
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-stone-100 text-2xl" aria-hidden>{icon}</span>
        <div>
          <h3 className="font-semibold text-stone-900">{n.title}</h3>
          <p className="text-sm text-stone-500">
            {label} · {[n.studentFirstName, n.studentGrade && `${n.studentGrade}. sınıf`, n.city].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <StatusBadge value={needStatusLabel[n.status]} />
    </div>
  );
}

function NeedProgress({ n }: { n: Need }) {
  return (
    <ProgressBar
      value={n.pledgedQuantity}
      max={n.quantity}
      label={`${n.pledgedQuantity}/${n.quantity} adet için söz verildi${n.deliveredQuantity ? ` · ${n.deliveredQuantity} teslim alındı` : ""}`}
    />
  );
}

// ======================= Öğrenci: İhtiyaçlarım
export function StudentNeedsPage() {
  const toast = useToast();
  const list = useAsync(() => donationsApi.myNeeds(), []);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useHubEvent("donationUpdated", (n) => list.setData((d) => d && d.map((x) => (x.id === n.id ? n : x))));
  const replace = (n: Need) => list.setData((d) => d && d.map((x) => (x.id === n.id ? n : x)));

  async function delivered(p: Pledge) {
    setBusy(p.id);
    try {
      await donationsApi.delivered(p.id);
      replace(await donationsApi.need(p.needId));
      toast.show("Teslim alındı olarak işaretlendi. Bağışçıya teşekkürler!", { tone: "success" });
    } catch (err) { toast.show(errorMessage(err), { tone: "error" }); } finally { setBusy(null); }
  }
  async function close(n: Need) {
    if (!window.confirm(`"${n.title}" ilanı kapatılsın mı? Yeni bağış sözü alamaz.`)) return;
    setBusy(n.id);
    try { replace(await donationsApi.closeNeed(n.id)); } catch (err) { toast.show(errorMessage(err), { tone: "error" }); } finally { setBusy(null); }
  }

  const openCount = (list.data ?? []).filter((n) => n.status === "Open" || n.status === "PartiallyMet").length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="İhtiyaçlarım"
        subtitle="Kitap, kırtasiye, cihaz gibi eğitim ihtiyaçlarını yaz; bağışçılar destek olsun."
        actions={!creating && <Button disabled={openCount >= 3} title={openCount >= 3 ? "En fazla 3 açık ilan" : undefined} onClick={() => setCreating(true)}>+ Yeni ihtiyaç</Button>}
      />
      {creating && (
        <NeedForm onCancel={() => setCreating(false)} onCreated={(n) => { setCreating(false); list.setData((d) => [n, ...(d ?? [])]); toast.show("İlanın yayında.", { tone: "success" }); }} />
      )}
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data?.length === 0 && !creating && <EmptyState title="Henüz ilanın yok">"Yeni ihtiyaç" ile ilk ilanını oluştur.</EmptyState>}
      <div className="space-y-4">
        {list.data?.map((n) => (
          <Card key={n.id} className="p-5">
            <NeedHeader n={n} />
            {n.description && <p className="mt-2 text-sm text-stone-600">{n.description}</p>}
            <div className="mt-3"><NeedProgress n={n} /></div>
            {n.pledges.length > 0 && (
              <ul className="mt-4 divide-y divide-stone-100 rounded-lg bg-stone-50 px-3">
                {n.pledges.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      <b>{p.donorFirstName}</b> · {p.quantity} adet <StatusBadge value={pledgeStatusLabel[p.status]} />
                      {p.note && <span className="block text-xs text-stone-500">“{p.note}”</span>}
                    </span>
                    {p.status === "Pledged" && <Button className="px-3 py-1" loading={busy === p.id} onClick={() => delivered(p)}>Teslim aldım</Button>}
                  </li>
                ))}
              </ul>
            )}
            {(n.status === "Open" || n.status === "PartiallyMet") && (
              <div className="mt-3 text-right"><Button variant="ghost" loading={busy === n.id} onClick={() => close(n)}>İlanı kapat</Button></div>
            )}
          </Card>
        ))}
      </div>
      <p className="mt-6 text-center text-xs text-stone-500">{DELIVERY_NOTE}</p>
      {/* TODO(backend): Need/Pledge'de karşı tarafın kullanıcı Id'si yok; bağış ekranlarından şikâyet açılamıyor (frontend-guide §7.12). */}
    </div>
  );
}

function NeedForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (n: Need) => void }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<NeedCategory>("Book");
  const [quantity, setQuantity] = useState(1);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);
  const fe = (n: string) => (error instanceof ApiError ? error.field(n) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await donationsApi.createNeed({ title: title.trim(), category, quantity, description: description.trim() || undefined }));
    } catch (err) {
      setError(err instanceof ApiError ? err : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <form onSubmit={submit} className="space-y-4">
        <Alert tone="sky">Adres, telefon gibi kişisel bilgilerini yazma; ilanında yalnızca adın, sınıfın ve şehrin görünür.</Alert>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem_6rem]">
          <Field label="Ne lazım?" error={fe("Title")}>
            <Input required minLength={5} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Örn. 7. sınıf matematik soru bankası" />
          </Field>
          <Field label="Kategori" error={fe("Category")}>
            <Select value={category} onChange={(e) => setCategory(e.target.value as NeedCategory)}>
              {NEED_CATEGORIES.map((c) => <option key={c} value={c}>{needCategoryLabel[c][1]} {needCategoryLabel[c][0]}</option>)}
            </Select>
          </Field>
          <Field label="Adet" error={fe("Quantity")}>
            <Input type="number" min={1} max={50} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
          </Field>
        </div>
        <Field label="Açıklama (isteğe bağlı)" error={fe("Description")}>
          <Textarea maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Neden ihtiyacın var, nasıl kullanacaksın?" />
        </Field>
        {error && <Alert>{typeof error === "string" ? error : errorMessage(error)}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button>
          <Button type="submit" loading={busy}>İlanı yayınla</Button>
        </div>
      </form>
    </Card>
  );
}

// ======================= Bağışçı ve admin: ihtiyaç ilanları
function NeedsBrowser({ admin }: { admin?: boolean }) {
  const toast = useToast();
  const [f, setF] = useState<{ category?: NeedCategory; level?: EducationLevel; city?: string; page: number }>({ page: 1 });
  const [cityInput, setCityInput] = useState("");
  const list = useAsync(() => donationsApi.needs({ ...f, pageSize: 12 }), [JSON.stringify(f)]);
  const [pledgeFor, setPledgeFor] = useState<Need | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p, page: p.page ?? 1 }));
  const pages = list.data ? Math.max(1, Math.ceil(list.data.totalCount / list.data.pageSize)) : 1;

  async function close(n: Need) {
    if (!window.confirm(`"${n.title}" ilanı kapatılsın mı?`)) return;
    setBusy(n.id);
    try { await donationsApi.closeNeed(n.id); void list.reload(); toast.show("İlan kapatıldı.", { tone: "success" }); }
    catch (err) { toast.show(errorMessage(err), { tone: "error" }); } finally { setBusy(null); }
  }

  return (
    <>
      <Card className="mb-5 p-4">
        <form className="grid items-end gap-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); set({ city: cityInput.trim() || undefined }); }}>
          <Field label="Kategori">
            <Select value={f.category ?? ""} onChange={(e) => set({ category: (e.target.value || undefined) as NeedCategory | undefined })}>
              <option value="">Tümü</option>
              {NEED_CATEGORIES.map((c) => <option key={c} value={c}>{needCategoryLabel[c][0]}</option>)}
            </Select>
          </Field>
          <Field label="Kademe">
            <Select value={f.level ?? ""} onChange={(e) => set({ level: (e.target.value || undefined) as EducationLevel | undefined })}>
              <option value="">Tümü</option>
              {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
            </Select>
          </Field>
          <Field label="Şehir"><Input value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="Örn. Van" /></Field>
          <Button type="submit" variant="secondary">Filtrele</Button>
        </form>
      </Card>
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data?.items.length === 0 && <EmptyState title="Açık ilan yok">Filtreleri değiştirmeyi dene.</EmptyState>}
      <div className="grid gap-4 md:grid-cols-2">
        {list.data?.items.map((n) => {
          const left = n.quantity - n.pledgedQuantity;
          const mine = n.pledges.filter((p) => p.status !== "Cancelled").reduce((a, p) => a + p.quantity, 0);
          return (
            <Card key={n.id} className="flex flex-col p-5">
              <NeedHeader n={n} />
              {n.description && <p className="mt-2 text-sm text-stone-600">{n.description}</p>}
              <div className="mt-3"><NeedProgress n={n} /></div>
              {!admin && mine > 0 && <p className="mt-2 text-sm font-medium text-emerald-700">Bu ilana {mine} adet söz verdiniz.</p>}
              {admin && n.pledges.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-stone-600">
                  {n.pledges.map((p) => <li key={p.id}>{p.donorFirstName} · {p.quantity} adet · {pledgeStatusLabel[p.status][0]}</li>)}
                </ul>
              )}
              <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                <span className="text-sm text-stone-500">Kalan: <b>{left}</b> adet</span>
                {admin
                  ? <Button variant="danger" loading={busy === n.id} onClick={() => close(n)}>İlanı kapat</Button>
                  : <Button disabled={left <= 0} onClick={() => setPledgeFor(n)}>Destek ol</Button>}
              </div>
            </Card>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button variant="ghost" disabled={f.page <= 1} onClick={() => set({ page: f.page - 1 })}>← Önceki</Button>
          <span className="text-stone-500">{f.page} / {pages}</span>
          <Button variant="ghost" disabled={f.page >= pages} onClick={() => set({ page: f.page + 1 })}>Sonraki →</Button>
        </div>
      )}
      {pledgeFor && <PledgeDialog need={pledgeFor} onClose={() => setPledgeFor(null)} onDone={() => { setPledgeFor(null); void list.reload(); }} />}
    </>
  );
}

function PledgeDialog({ need, onClose, onDone }: { need: Need; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const left = need.quantity - need.pledgedQuantity;
  const [quantity, setQuantity] = useState(Math.min(1, left));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await donationsApi.pledge(need.id, { quantity, note: note.trim() || undefined });
      toast.show("Teşekkürler! Taahhüdün kaydedildi.", { tone: "success" });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Destek ol" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <NeedHeader n={need} />
        <Field label={`Kaç adet? (en fazla ${left})`}>
          <Input type="number" min={1} max={left} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        </Field>
        <Field label="Not (isteğe bağlı)">
          <Textarea className="min-h-16" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Öğrenciye kısa bir mesaj" />
        </Field>
        <p className="text-xs text-stone-500">{DELIVERY_NOTE}</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Vazgeç</Button>
          <Button type="submit" loading={busy} disabled={quantity < 1 || quantity > left} className="flex-1">Söz ver</Button>
        </div>
      </form>
    </Modal>
  );
}

export function DonorHomePage() {
  const { user } = useAuth();
  const pledges = useAsync(() => donationsApi.myPledges(), []);
  const active = (pledges.data ?? []).filter((p) => p.status !== "Cancelled");
  const delivered = active.filter((p) => p.status === "Delivered").length;
  return (
    <div>
      <PageHeader
        title={`Hoş geldiniz ${user?.fullName.split(" ")[0] ?? ""}`}
        subtitle="Öğrencilerin eğitim ihtiyaçları. Platform yalnızca aracılık eder."
        actions={pledges.data && (
          <span className="rounded-xl bg-white px-4 py-2 text-sm ring-1 ring-stone-200">
            <b>{active.length}</b> taahhüt · <b>{delivered}</b> teslim edildi
          </span>
        )}
      />
      <NeedsBrowser />
    </div>
  );
}

export function AdminNeedsPage() {
  return (
    <div>
      <PageHeader title="İhtiyaç ilanları" subtitle="Açık ilanları denetleyin; uygunsuz ilanı kapatın." />
      <NeedsBrowser admin />
    </div>
  );
}

export function DonorPledgesPage() {
  const toast = useToast();
  const list = useAsync(() => donationsApi.myPledges(), []);
  const [busy, setBusy] = useState<string | null>(null);

  async function cancel(p: Pledge) {
    if (!window.confirm(`"${p.needTitle}" için verdiğiniz söz iptal edilsin mi?`)) return;
    setBusy(p.id);
    try {
      const u = await donationsApi.cancelPledge(p.id);
      list.setData((d) => d && d.map((x) => (x.id === u.id ? u : x)));
    } catch (err) { toast.show(errorMessage(err), { tone: "error" }); } finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Taahhütlerim" subtitle={DELIVERY_NOTE} />
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data?.length === 0 && <EmptyState title="Henüz taahhüdünüz yok">İhtiyaçlar sayfasından bir öğrenciye destek olabilirsiniz.</EmptyState>}
      <ul className="space-y-3">
        {list.data?.map((p) => (
          <li key={p.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-stone-900">{p.needTitle}</p>
                <p className="text-sm text-stone-500">{p.quantity} adet · {formatDateTime(p.createdAt)}</p>
                {p.note && <p className="text-xs text-stone-500">“{p.note}”</p>}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge value={pledgeStatusLabel[p.status]} />
                {p.status === "Pledged" && <Button variant="ghost" loading={busy === p.id} onClick={() => cancel(p)}>İptal et</Button>}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
