// Öğrenci: gönüllüleri incele (frontend-guide §6.6).
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { volunteerApi, type VolunteerSearch } from "../../api/endpoints";
import { errorMessage } from "../../api/http";
import type { EducationLevel, ExpertiseKind, PagedResult, VolunteerPublic } from "../../api/types";
import { AvailabilityList, ExpertiseBadges, Rating, ReviewList } from "../../components/VolunteerSummary";
import { useAsync } from "../../lib/useAsync";
import { RequestDialog } from "../RequestsPages";
import { Alert, Badge, Button, Card, Checkbox, EmptyState, Field, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { LEVELS, levelLabel, presenceLabel } from "../../lib/format";
import { useSubjects } from "../../lib/useCurriculum";

const PAGE_SIZE = 12;

function PresenceDot({ p }: { p: VolunteerPublic["presence"] }) {
  const tone = p === "Available" ? "green" : p === "Busy" ? "amber" : "neutral";
  return <Badge tone={tone}>{presenceLabel[p]}</Badge>;
}

export function VolunteersPage() {
  const [filters, setFilters] = useState<VolunteerSearch>({ onlyAvailable: false, page: 1, pageSize: PAGE_SIZE });
  const [mentorInput, setMentorInput] = useState("");
  const [data, setData] = useState<PagedResult<VolunteerPublic> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const subjects = useSubjects(filters.level);

  useEffect(() => {
    let alive = true;
    setData(null);
    volunteerApi.search(filters)
      .then((r) => { if (alive) { setData(r); setError(null); } })
      .catch((e) => { if (alive) setError(errorMessage(e)); });
    return () => { alive = false; };
  }, [filters]);

  // Mentorluk alanı yazılırken her harfte istek atmamak için kısa bekleme.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setFilters((f) => (f.mentorshipField ?? "") === mentorInput.trim() ? f : { ...f, mentorshipField: mentorInput.trim() || undefined, page: 1 });
    }, 400);
    return () => window.clearTimeout(id);
  }, [mentorInput]);

  const set = (p: Partial<VolunteerSearch>) => setFilters((f) => ({ ...f, ...p, page: p.page ?? 1 }));
  const page = filters.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader title="Gönüllüler" subtitle="Ders anlatan eğitmenler ve bölüm/kariyer mentorları." />

      <Card className="mb-6">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Kademe">
            <Select value={filters.level ?? ""} onChange={(e) => set({ level: (e.target.value || undefined) as EducationLevel | undefined, subject: undefined })}>
              <option value="">Tümü</option>
              {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
            </Select>
          </Field>
          <Field label="Ders">
            <Select value={filters.subject ?? ""} onChange={(e) => set({ subject: e.target.value || undefined })}>
              <option value="">Tümü</option>
              {subjects.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="Mentorluk alanı">
            <Input value={mentorInput} onChange={(e) => setMentorInput(e.target.value)} placeholder="Örn. Bilgisayar" />
          </Field>
          <div className="pb-2">
            <Checkbox label="Sadece şu an müsait olanlar" checked={!!filters.onlyAvailable} onChange={(e) => set({ onlyAvailable: e.target.checked })} />
          </div>
        </div>
      </Card>

      {error && <Alert>{error}</Alert>}
      {!data && !error && <Spinner label="Yükleniyor" />}
      {data && data.items.length === 0 && <EmptyState title="Gönüllü bulunamadı">Filtreleri genişletmeyi deneyin.</EmptyState>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.items.map((v) => (
          <Link key={v.userId} to={`/student/volunteers/${v.userId}`} className="group">
            <Card className="h-full transition group-hover:ring-brand-300">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-stone-900 group-hover:text-brand-800">{v.fullName}</h2>
                  <p className="text-sm text-stone-500">{v.department}{v.university && ` · ${v.university}`}</p>
                </div>
                <PresenceDot p={v.presence} />
              </div>
              <div className="mt-2"><Rating avg={v.ratingAverage} count={v.ratingCount} /></div>
              <div className="mt-3"><ExpertiseBadges items={v.expertises} /></div>
            </Card>
          </Link>
        ))}
      </div>

      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button variant="ghost" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>← Önceki</Button>
          <span className="text-stone-500">{page} / {pages}</span>
          <Button variant="ghost" disabled={page >= pages} onClick={() => set({ page: page + 1 })}>Sonraki →</Button>
        </div>
      )}
    </div>
  );
}

export function VolunteerDetailPage() {
  const { id = "" } = useParams();
  const [v, setV] = useState<VolunteerPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<ExpertiseKind | null>(null);
  const reviews = useAsync(() => volunteerApi.reviews(id, 1, 20), [id]);

  useEffect(() => {
    volunteerApi.get(id).then(setV).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <Alert>{error}</Alert>;
  if (!v) return <Spinner label="Yükleniyor" />;
  const canCurriculum = v.expertises.some((e) => e.kind === "Curriculum");
  const canMentor = v.expertises.some((e) => e.kind === "Mentorship");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to="/student/volunteers" className="text-sm font-medium text-brand-700 hover:underline">← Gönüllüler</Link>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{v.fullName}</h1>
            <p className="text-stone-500">{v.department}{v.university && ` · ${v.university}`}</p>
            {v.occupation && <p className="text-sm text-stone-500">{v.occupation}</p>}
          </div>
          <div className="text-right">
            <PresenceDot p={v.presence} />
            <div className="mt-1"><Rating avg={v.ratingAverage} count={v.ratingCount} /></div>
          </div>
        </div>
        {v.bio && <p className="mt-4 text-stone-700">{v.bio}</p>}
        <div className="mt-5"><ExpertiseBadges items={v.expertises} /></div>
        <div className="mt-5 flex flex-wrap gap-2">
          {canCurriculum && <Button onClick={() => setRequest("Curriculum")}>Birebir ders iste</Button>}
          {canMentor && <Button variant={canCurriculum ? "secondary" : "primary"} onClick={() => setRequest("Mentorship")}>Mentorluk görüşmesi iste</Button>}
        </div>
      </Card>

      <div className="grid gap-6 sm:grid-cols-[1fr_2fr]">
        <Card>
          <h2 className="mb-3 font-semibold text-stone-900">Müsait olduğu saatler</h2>
          <AvailabilityList items={v.availability} />
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold text-stone-900">Yorumlar</h2>
          <ReviewList data={reviews.data?.items} />
        </Card>
      </div>

      {request && <RequestDialog target={v} kind={request} onClose={() => setRequest(null)} />}
    </div>
  );
}
