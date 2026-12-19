// Admin: gönüllü başvuruları (frontend-guide §6.7).
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "../../api/endpoints";
import { errorMessage } from "../../api/http";
import type { PagedResult, VolunteerApprovalStatus, VolunteerProfile } from "../../api/types";
import { AvailabilityList, ExpertiseBadges, Rating } from "../../components/VolunteerSummary";
import { Alert, Badge, Button, Card, EmptyState, Field, PageHeader, Spinner, Textarea } from "../../components/ui";
import { cx } from "../../lib/cx";
import { approvalLabel, formatDateTime } from "../../lib/format";

const TABS: VolunteerApprovalStatus[] = ["Pending", "Approved", "Rejected", "Suspended"];
const PAGE_SIZE = 20;

export function AdminVolunteersPage() {
  const [status, setStatus] = useState<VolunteerApprovalStatus>("Pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PagedResult<VolunteerProfile> | null>(null);
  const [selected, setSelected] = useState<VolunteerProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await adminApi.volunteers({ status, page, pageSize: PAGE_SIZE });
      setData(res);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [status, page]);

  useEffect(() => { setData(null); void load(); }, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader title="Gönüllü başvuruları" subtitle="Başvuruları inceleyin, onaylayın ya da askıya alın." />

      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-stone-200/60 p-1">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={status === t}
            onClick={() => { setStatus(t); setPage(1); setSelected(null); }}
            className={cx("flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium", status === t ? "bg-white shadow-sm" : "text-stone-600 hover:text-stone-900")}
          >
            {approvalLabel[t]}
            {status === t && data && <span className="ml-2 text-stone-400">{data.totalCount}</span>}
          </button>
        ))}
      </div>

      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-2 lg:col-span-2">
          {!data ? <Spinner label="Yükleniyor" /> : data.items.length === 0 ? (
            <EmptyState title="Kayıt yok">Bu durumda gönüllü bulunmuyor.</EmptyState>
          ) : data.items.map((v) => (
            <button
              key={v.userId}
              onClick={() => setSelected(v)}
              className={cx(
                "w-full rounded-xl bg-white p-4 text-left ring-1 transition",
                selected?.userId === v.userId ? "ring-2 ring-brand-600" : "ring-stone-200 hover:ring-stone-300",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-900">{v.fullName}</span>
                <span className="text-xs text-stone-400">{formatDateTime(v.registeredAt)}</span>
              </div>
              <p className="text-sm text-stone-500">{v.department}{v.university && ` · ${v.university}`}</p>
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
          {selected ? (
            <VolunteerReview
              key={selected.userId}
              volunteer={selected}
              onUpdated={(v) => {
                setSelected(v);
                // Durumu değişen gönüllü bu sekmeden çıkar.
                if (v.approvalStatus !== status) void load();
              }}
            />
          ) : (
            <EmptyState title="Bir başvuru seçin">Detaylar ve işlemler burada görünür.</EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}

function VolunteerReview({ volunteer: v, onUpdated }: { volunteer: VolunteerProfile; onUpdated: (v: VolunteerProfile) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(name: string, fn: (id: string, note?: string) => Promise<VolunteerProfile>) {
    setBusy(name);
    setError(null);
    try {
      onUpdated(await fn(v.userId, note.trim() || undefined));
      setNote("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const tone = { Pending: "amber", Approved: "green", Rejected: "rose", Suspended: "rose" } as const;

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">{v.fullName}</h2>
          <p className="text-sm text-stone-500">{v.email}</p>
        </div>
        <Badge tone={tone[v.approvalStatus]}>{approvalLabel[v.approvalStatus]}</Badge>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-stone-500">Bölüm</dt><dd className="font-medium">{v.department}</dd></div>
        <div><dt className="text-stone-500">Üniversite</dt><dd className="font-medium">{v.university ?? "–"}</dd></div>
        <div><dt className="text-stone-500">Meslek</dt><dd className="font-medium">{v.occupation ?? "–"}</dd></div>
        <div><dt className="text-stone-500">Puan</dt><dd><Rating avg={v.ratingAverage} count={v.ratingCount} /></dd></div>
      </dl>
      {v.bio && <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">{v.bio}</p>}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-stone-700">Yetkinlikler</h3>
        <ExpertiseBadges items={v.expertises} />
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-stone-700">Müsaitlik</h3>
        <AvailabilityList items={v.availability} />
      </section>

      {v.reviewNote && (
        <p className="text-sm text-stone-600">
          <span className="font-semibold">Son not:</span> {v.reviewNote}
          {v.reviewedAt && <span className="text-stone-400"> · {formatDateTime(v.reviewedAt)}</span>}
        </p>
      )}

      <div className="space-y-3 border-t border-stone-200 pt-4">
        <Field label="Not (isteğe bağlı, gönüllü görür)">
          <Textarea className="min-h-16" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          {v.approvalStatus === "Pending" && (
            <>
              <Button loading={busy === "approve"} disabled={!!busy} onClick={() => act("approve", adminApi.approve)}>Onayla</Button>
              <Button variant="danger" loading={busy === "reject"} disabled={!!busy} onClick={() => act("reject", adminApi.reject)}>Reddet</Button>
            </>
          )}
          {v.approvalStatus === "Approved" && (
            <Button variant="danger" loading={busy === "suspend"} disabled={!!busy} onClick={() => act("suspend", adminApi.suspend)}>Askıya al</Button>
          )}
          {(v.approvalStatus === "Rejected" || v.approvalStatus === "Suspended") && (
            <Button loading={busy === "approve"} disabled={!!busy} onClick={() => act("approve", adminApi.approve)}>Yeniden onayla</Button>
          )}
        </div>
      </div>
    </Card>
  );
}
