// Kısa bildirimler (sağ altta). useToast().show("Mesaj", { tone, action }) ile gösterilir.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cx } from "../lib/cx";

type ToastTone = "info" | "success" | "error";
interface ToastItem { id: number; text: string; tone: ToastTone; action?: { label: string; onClick: () => void } }
interface ToastApi { show: (text: string, opts?: { tone?: ToastTone; action?: ToastItem["action"]; ms?: number }) => void }

const ToastContext = createContext<ToastApi>({ show: () => {} });
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const remove = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const show = useCallback<ToastApi["show"]>((text, opts = {}) => {
    const id = nextId++;
    setItems((l) => [...l.slice(-3), { id, text, tone: opts.tone ?? "info", action: opts.action }]);
    window.setTimeout(() => remove(id), opts.ms ?? (opts.action ? 10000 : 5000));
  }, [remove]);
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end">
        {items.map((t) => (
          <div key={t.id} role="status" className={cx(
            "pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ring-1",
            t.tone === "error" ? "bg-rose-50 text-rose-800 ring-rose-200" : t.tone === "success" ? "bg-emerald-50 text-emerald-900 ring-emerald-200" : "bg-white text-stone-800 ring-stone-200",
          )}>
            <span className="flex-1">{t.text}</span>
            {t.action && (
              <button onClick={() => { t.action!.onClick(); remove(t.id); }} className="whitespace-nowrap rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white">
                {t.action.label}
              </button>
            )}
            <button onClick={() => remove(t.id)} aria-label="Kapat" className="text-lg text-stone-400 hover:text-stone-700">×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
