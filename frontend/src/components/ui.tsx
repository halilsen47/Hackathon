// Küçük, tekrar kullanılan arayüz parçaları. Yeni bir ekran yaparken önce bunlara bakın.
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

import { cx } from "../lib/cx";

type Variant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  variant = "primary", loading, className, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  const styles: Record<Variant, string> = {
    primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-700/50",
    secondary: "bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-50",
    danger: "bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-600/50",
    ghost: "text-stone-700 hover:bg-stone-200/70 disabled:opacity-50",
  };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed",
        styles[variant], className,
      )}
    >
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  );
}

export function Field({ label, error, hint, children, className }: {
  label: string; error?: string; hint?: string; children: ReactNode; className?: string;
}) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-sm text-rose-600">{error}</span>
        : hint ? <span className="mt-1 block text-xs text-stone-500">{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm shadow-xs placeholder:text-stone-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:bg-stone-100";

// Genişlik verilmemişse alan tam genişlikte olur (className="w-36" gibi değerler bunu ezer).
const width = (className?: string) => (/(^|\s)(w-|flex-1)/.test(className ?? "") ? "" : "w-full");

export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) =>
  <input {...p} className={cx(inputCls, width(className), className)} />;

export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) =>
  <textarea {...p} className={cx(inputCls, "min-h-24", width(className), className)} />;

export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) =>
  <select {...p} className={cx(inputCls, "pr-8", width(className), className)}>{children}</select>;

export function Checkbox({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm text-stone-700">
      <input type="checkbox" {...p} className="mt-0.5 size-4 rounded accent-brand-700" />
      <span>{label}</span>
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200", className)}>{children}</div>;
}

import type { Tone } from "../lib/format";
const toneCls: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700",
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
  amber: "bg-amber-50 text-amber-800",
  rose: "bg-rose-50 text-rose-700",
  sky: "bg-sky-50 text-sky-800",
  green: "bg-emerald-50 text-emerald-800",
};

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", toneCls[tone])}>{children}</span>;
}

export function Alert({ children, tone = "rose", title }: { children?: ReactNode; tone?: Tone; title?: string }) {
  return (
    <div role={tone === "rose" ? "alert" : "status"} className={cx("rounded-lg px-4 py-3 text-sm", toneCls[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-stone-500" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-brand-600 border-r-transparent" />
      {label}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-10 text-center">
      <p className="font-semibold text-stone-700">{title}</p>
      {children && <div className="mt-2 text-sm text-stone-500">{children}</div>}
    </div>
  );
}

/** Backend'de henüz olmayan özellikler için görünür işaret (frontend-guide §7). */
export function ComingSoon({ children }: { children: ReactNode }) {
  return <Badge tone="amber">Yakında · {children}</Badge>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">{title}</h1>
        {subtitle && <p className="mt-1 text-stone-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}


/** [etiket, renk] çiftinden durum rozeti (lib/format.ts → *StatusLabel). */
export function StatusBadge({ value }: { value: [string, Tone] }) {
  return <Badge tone={value[1]}>{value[0]}</Badge>;
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
        <div className="h-full rounded-full bg-brand-600 transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      {label && <p className="mt-1 text-xs text-stone-500">{label}</p>}
    </div>
  );
}

/** Ekranın ortasında pencere. Esc ve arka plana tıklama kapatır. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-900/50 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className={cx("w-full rounded-2xl bg-white shadow-2xl", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3">
          <h2 className="font-bold text-stone-900">{title}</h2>
          <button onClick={onClose} aria-label="Kapat" className="grid size-8 place-items-center rounded-lg text-xl text-stone-500 hover:bg-stone-100">×</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/** Yıldız puanı: onChange verilirse seçilebilir. */
export function StarRating({ value, onChange, size = "text-2xl" }: { value: number; onChange?: (v: number) => void; size?: string }) {
  return (
    <div className={cx("flex gap-0.5", size)} role={onChange ? "radiogroup" : "img"} aria-label={`${value} / 5 yıldız`}>
      {[1, 2, 3, 4, 5].map((n) => onChange ? (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} yıldız`} onClick={() => onChange(n)}
          className={cx("leading-none transition-transform hover:scale-110", n <= value ? "text-amber-400" : "text-stone-300")}>★</button>
      ) : (
        <span key={n} className={n <= Math.round(value) ? "text-amber-400" : "text-stone-300"}>★</span>
      ))}
    </div>
  );
}

/** Basit sekme çubuğu. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-stone-200/60 p-1">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx("flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium", value === t.id ? "bg-white shadow-sm" : "text-stone-600 hover:text-stone-900")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
