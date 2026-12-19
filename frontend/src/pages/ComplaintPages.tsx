// Şikâyet (frontend-guide §7.11, §7.12): kullanıcının şikâyetleri ve admin moderasyon paneli.
import { useState } from "react";
import { adminComplaintsApi, complaintsApi } from "../api/endpoints";
import { errorMessage } from "../api/http";
import type { AdminComplaint, ComplaintAction, ComplaintStatus, ComplaintUser } from "../api/types";
import { useToast } from "../components/Toast";
import { Alert, Badge, Button, Card, EmptyState, Field, PageHeader, Select, Spinner, StatusBadge, Tabs, Textarea } from "../components/ui";
import { cx } from "../lib/cx";
import { complaintReasonLabel, complaintStatusLabel, formatDateTime, roleLabel, sessionTypeLabel } from "../lib/format";
import { useAsync } from "../lib/useAsync";

// ======================= Şikâyetlerim
export function MyComplaintsPage() {
  const list = useAsync(() => complaintsApi.mine(), []);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Şikâyetlerim" subtitle="Gönderdiğin şikâyetler ve durumları. Şikâyetlerini yalnızca yöneticiler görür." />
      {list.error && <Alert>{list.error}</Alert>}
      {!list.data && !list.error && <Spinner label="Yükleniyor" />}
      {list.data?.length === 0 && (
        <EmptyState title="Şikâyetin yok">Bir oturumda sorun yaşarsan oturum odasından ya da puanlama penceresinden şikâyet edebilirsin.</EmptyState>
      )}
      <ul className="space-y-3">
        {list.data?.map((c) => (
          <li key={c.id}>
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-stone-900">{c.reportedUserName}</p>
                  <p className="text-sm text-stone-500">{complaintReasonLabel[c.reason]} · {formatDateTime(c.createdAt)}</p>
                </div>
                <StatusBadge value={complaintStatusLabel[c.status]} />
              </div>
              {c.description && <p className="mt-2 text-sm text-stone-700">{c.description}</p>}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ======================= Admin: Şikâyetler
type Tab = "Open" | "UnderReview" | "closed" | "all";

export function AdminComplaintsPage() {
  const [tab, setTab] = useState<Tab>("Open");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminComplaint | null>(null);
  // "Kapananlar" iki durumu birleştirir; backend tek durum aldığı için durumsuz çekip süzüyoruz.
  const status: ComplaintStatus | undefined = tab === "Open" || tab === "UnderReview" ? tab : undefined;
  const list = useAsync(() => adminComplaintsApi.list({ status, page, pageSize: tab === "closed" ? 100 : 20 }), [tab, page]);
  const items = (list.data?.items ?? []).filter((c) => tab !== "closed" || c.status === "Resolved" || c.status === "Dismissed");
  const pages = list.data && tab !== "closed" ? Math.max(1, Math.ceil(list.data.totalCount / list.data.pageSize)) : 1;

  const onUpdated = (c: AdminComplaint) => {
    setSelected(c);
    list.setData((d) => d && { ...d, items: d.items.map((x) => (x.id === c.id ? c : x)) });
  };

  return (
    <div>
      <PageHeader title="Şikâyetler" subtitle="Kullanıcı şikâyetlerini inceleyin ve sonuçlandırın." />
      <Tabs
        value={tab}
        onChange={(t) => { setTab(t); setPage(1); setSelected(null); }}
        tabs={[
          { id: "Open", label: <>Açık{tab === "Open" && list.data ? <span className="ml-2 text-stone-400">{list.data.totalCount}</span> : null}</> },
          { id: "UnderReview", label: "İnceleniyor" },
          { id: "closed", label: "Kapananlar" },
          { id: "all", label: "Tümü" },
        ]}
      />
      {list.error && <Alert>{list.error}</Alert>}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-2 lg:col-span-2">
          {!list.data && !list.error && <Spinner label="Yükleniyor" />}
          {list.data && !items.length && <EmptyState title="Şikâyet yok" />}
          {items.map((c) => (
            <button key={c.id} onClick={() => setSelected(c)} className={cx(
              "w-full rounded-xl bg-white p-4 text-left ring-1 transition",
              selected?.id === c.id ? "ring-2 ring-brand-600" : "ring-stone-200 hover:ring-stone-300",
            )}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-900">{c.reported.fullName}</span>
                <StatusBadge value={complaintStatusLabel[c.status]} />
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-stone-500">
                {complaintReasonLabel[c.reason]}
                {c.reported.complaintCount >= 2 && <Badge tone="rose">{c.reported.complaintCount} şikâyet</Badge>}
                {c.reported.isBanned && <Badge tone="rose">Yasaklı</Badge>}
              </p>
              <p className="mt-1 text-xs text-stone-400">{c.reporter.fullName} · {formatDateTime(c.createdAt)}{c.sessionTitle && ` · ${c.sessionTitle}`}</p>
            </button>
          ))}
          {pages > 1 && (
            <div className="flex items-center justify-between pt-2 text-sm">
              <Button variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Önceki</Button>
              <span className="text-stone-500">{page} / {pages}</span>
              <Button variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Sonraki →</Button>
            </div>
          )}
        </div>
        <div className="lg:col-span-3">
          {selected ? <ComplaintDetail key={selected.id} c={selected} onUpdated={onUpdated} />
            : <EmptyState title="Bir şikâyet seçin">Detay ve işlemler burada görünür.</EmptyState>}
        </div>
      </div>
    </div>
  );
}

function UserBox({ title, u }: { title: string; u: ComplaintUser }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3 text-sm">
      <p className="text-xs font-semibold text-stone-500">{title}</p>
      <p className="font-semibold text-stone-900">{u.fullName}</p>
      <p className="text-stone-500">{u.email} · {u.roles.map((r) => roleLabel[r]).join(", ")}</p>
      <p className="mt-1 flex flex-wrap gap-1.5">
        <Badge tone={u.complaintCount >= 2 ? "rose" : "neutral"}>Hakkında {u.complaintCount} şikâyet</Badge>
        {u.isBanned && <Badge tone="rose">Yasaklı</Badge>}
        {u.volunteerStatus === "Suspended" && <Badge tone="amber">Askıda</Badge>}
      </p>
    </div>
  );
}

function ComplaintDetail({ c, onUpdated }: { c: AdminComplaint; onUpdated: (c: AdminComplaint) => void }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [action, setAction] = useState<ComplaintAction>("None");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isVolunteer = c.reported.roles.includes("Volunteer");
  const open = c.status === "Open" || c.status === "UnderReview";

  async function run(name: string, fn: () => Promise<AdminComplaint>) {
    setBusy(name);
    setError(null);
    try { onUpdated(await fn()); setNote(""); } catch (err) { setError(errorMessage(err)); } finally { setBusy(null); }
  }
  function resolve() {
    if (action === "BanUser" && !window.confirm("Bu kullanıcı hemen sistemden çıkarılacak ve giriş yapamayacak. Devam edilsin mi?")) return;
    void run("resolve", () => adminComplaintsApi.resolve(c.id, { action, note: note.trim() || undefined }));
  }
  async function unban() {
    setBusy("unban");
    try {
      const u = await adminComplaintsApi.unban(c.reported.id);
      onUpdated({ ...c, reported: u });
      toast.show("Yasak kaldırıldı.", { tone: "success" });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(null); }
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-stone-900">{complaintReasonLabel[c.reason]}</h2>
          <p className="text-sm text-stone-500">
            {formatDateTime(c.createdAt)}
            {c.sessionType && <> · {sessionTypeLabel[c.sessionType]}</>}
            {c.sessionTitle && <>: {c.sessionTitle}</>}
          </p>
        </div>
        <StatusBadge value={complaintStatusLabel[c.status]} />
      </div>
      {c.description ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-stone-800">{c.description}</p> : <p className="text-sm text-stone-400">Açıklama yok.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <UserBox title="Şikâyet eden" u={c.reporter} />
        <UserBox title="Şikâyet edilen" u={c.reported} />
      </div>
      {c.adminNote && <p className="text-sm text-stone-600"><b>Yönetici notu:</b> {c.adminNote}{c.resolvedAt && <span className="text-stone-400"> · {formatDateTime(c.resolvedAt)}</span>}</p>}

      {open && (
        <div className="space-y-3 border-t border-stone-200 pt-4">
          <Field label="İşlem (haklı bulunursa)">
            <Select value={action} onChange={(e) => setAction(e.target.value as ComplaintAction)}>
              <option value="None">Sadece kapat</option>
              {isVolunteer && <option value="SuspendVolunteer">Gönüllüyü askıya al</option>}
              <option value="BanUser">Kullanıcıyı yasakla</option>
            </Select>
          </Field>
          <Field label="Not (isteğe bağlı, kullanıcıya gösterilmez)">
            <Textarea className="min-h-16" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            {c.status === "Open" && <Button variant="secondary" loading={busy === "review"} onClick={() => run("review", () => adminComplaintsApi.review(c.id))}>İncelemeye al</Button>}
            <Button variant={action === "None" ? "primary" : "danger"} loading={busy === "resolve"} onClick={resolve}>Haklı bul ve kapat</Button>
            <Button variant="ghost" loading={busy === "dismiss"} onClick={() => run("dismiss", () => adminComplaintsApi.dismiss(c.id, note.trim() || undefined))}>Yersiz bul</Button>
          </div>
        </div>
      )}
      {!open && error && <Alert>{error}</Alert>}
      {c.reported.isBanned && (
        <div className="border-t border-stone-200 pt-4">
          <Button variant="secondary" loading={busy === "unban"} onClick={unban}>Yasağı kaldır</Button>
          {c.reported.volunteerStatus === "Suspended" && <p className="mt-2 text-xs text-stone-500">Askıdaki gönüllüyü geri almak için Başvurular sayfasında "Yeniden onayla"yı kullanın.</p>}
        </div>
      )}
    </Card>
  );
}
