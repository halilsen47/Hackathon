// Gönüllü kaydı ve profil düzenleme için ortak çok satırlı alanlar (frontend-guide §6.1).
import type { AvailabilityInput, EducationLevel, ExpertiseInput, ExpertiseKind } from "../api/types";
import { emptyAvailability, emptyExpertise } from "../lib/expertise";
import { DAYS, LEVELS, dayLabel, levelLabel } from "../lib/format";
import { useSubjects, useTopics } from "../lib/useCurriculum";
import { Button, Input, Select } from "./ui";

function RemoveButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="Satırı sil"
      className="grid size-9 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600 disabled:hidden"
    >
      ×
    </button>
  );
}

function ExpertiseRow({ value, onChange, onRemove, canRemove }: {
  value: ExpertiseInput; onChange: (v: ExpertiseInput) => void; onRemove: () => void; canRemove: boolean;
}) {
  const subjects = useSubjects(value.kind === "Curriculum" ? value.level : undefined);
  const topics = useTopics(value.kind === "Curriculum" ? value.level : undefined, value.subject || undefined);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
      <Select
        aria-label="Tür"
        className="w-36"
        value={value.kind}
        onChange={(e) => onChange(e.target.value === "Curriculum" ? emptyExpertise() : { kind: e.target.value as ExpertiseKind, mentorshipField: "" })}
      >
        <option value="Curriculum">Ders</option>
        <option value="Mentorship">Mentorluk</option>
      </Select>

      {value.kind === "Curriculum" ? (
        <>
          <Select
            aria-label="Kademe"
            className="w-32"
            value={value.level}
            onChange={(e) => onChange({ ...value, level: e.target.value as EducationLevel, subject: "", topicCode: undefined })}
          >
            {LEVELS.map((l) => <option key={l} value={l}>{levelLabel[l]}</option>)}
          </Select>
          <Select
            aria-label="Ders"
            className="w-44"
            value={value.subject ?? ""}
            onChange={(e) => onChange({ ...value, subject: e.target.value, topicCode: undefined })}
          >
            <option value="">Ders seçin</option>
            {subjects.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Select
            aria-label="Konu (isteğe bağlı)"
            className="min-w-44 flex-1"
            value={value.topicCode ?? ""}
            disabled={!value.subject}
            onChange={(e) => onChange({ ...value, topicCode: e.target.value || undefined })}
          >
            <option value="">Tüm konular</option>
            {topics.map((t) => <option key={t.code} value={t.code}>{t.grade}. sınıf · {t.topic}</option>)}
          </Select>
        </>
      ) : (
        <Input
          aria-label="Mentorluk alanı"
          className="min-w-56 flex-1"
          placeholder="Örn. Bilgisayar Mühendisliği"
          value={value.mentorshipField ?? ""}
          onChange={(e) => onChange({ ...value, mentorshipField: e.target.value })}
        />
      )}
      <RemoveButton onClick={onRemove} disabled={!canRemove} />
    </div>
  );
}

export function ExpertiseEditor({ value, onChange, errors }: {
  value: ExpertiseInput[]; onChange: (v: ExpertiseInput[]) => void; errors?: string[];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-stone-700">Destek verebileceğiniz alanlar</legend>
      {value.map((e, i) => (
        <ExpertiseRow
          key={i}
          value={e}
          canRemove={value.length > 1}
          onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))}
          onRemove={() => onChange(value.filter((_, j) => j !== i))}
        />
      ))}
      {errors?.map((m, i) => <p key={i} className="text-sm text-rose-600">{m}</p>)}
      <Button type="button" variant="ghost" onClick={() => onChange([...value, emptyExpertise()])}>+ Alan ekle</Button>
    </fieldset>
  );
}

export function AvailabilityEditor({ value, onChange, errors }: {
  value: AvailabilityInput[]; onChange: (v: AvailabilityInput[]) => void; errors?: string[];
}) {
  const set = (i: number, patch: Partial<AvailabilityInput>) =>
    onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-stone-700">Haftalık müsait olduğunuz saatler</legend>
      {value.map((a, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
          <Select aria-label="Gün" className="w-36" value={a.dayOfWeek} onChange={(e) => set(i, { dayOfWeek: e.target.value as AvailabilityInput["dayOfWeek"] })}>
            {DAYS.map((d) => <option key={d} value={d}>{dayLabel[d]}</option>)}
          </Select>
          <Input aria-label="Başlangıç" type="time" className="w-32" value={a.startTime} onChange={(e) => set(i, { startTime: e.target.value })} />
          <span className="text-stone-400">–</span>
          <Input aria-label="Bitiş" type="time" className="w-32" value={a.endTime} onChange={(e) => set(i, { endTime: e.target.value })} />
          <span className="flex-1" />
          <RemoveButton onClick={() => onChange(value.filter((_, j) => j !== i))} disabled={value.length <= 1} />
        </div>
      ))}
      {errors?.map((m, i) => <p key={i} className="text-sm text-rose-600">{m}</p>)}
      <Button type="button" variant="ghost" onClick={() => onChange([...value, emptyAvailability()])}>+ Saat ekle</Button>
    </fieldset>
  );
}
