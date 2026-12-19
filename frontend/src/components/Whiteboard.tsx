// Ortak dijital tahta. Her değişiklik bir WhiteboardOp olarak onOp'a verilir; üst bileşen
// bunu kendi tahtasına uygular ve SignalR ile odaya gönderir (sunucu gönderene geri yollamaz).
import katex from "katex";
import "katex/dist/katex.min.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { DrawableOp, ShapeKind, WhiteboardOp } from "../api/types";
import { cx } from "../lib/cx";
import { BOARD_ASPECT, applyOp, drawOps, hitTest, newId, round } from "../lib/whiteboard";

type Tool = "pen" | ShapeKind | "text" | "formula" | "eraser";

const COLORS = ["#1c1917", "#0f766e", "#2563eb", "#dc2626", "#ca8a04"];
const WIDTHS = [{ v: 3, label: "İnce" }, { v: 6, label: "Orta" }, { v: 12, label: "Kalın" }];
const TEXT_SIZE = 28;      // tahta genişliğinin 1/1000'i
const FORMULA_SIZE = 32;
const SEND_EVERY_MS = 100; // uzun çizgide aynı id ile ara güncelleme (frontend-guide §6.5)
const MAX_POINTS = 1200;   // sayı adedi; aşılırsa çizgi yeni id ile devam eder (16 KB sınırı)

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: "pen", label: "Kalem", icon: "✎" },
  { id: "line", label: "Çizgi", icon: "╱" },
  { id: "arrow", label: "Ok", icon: "→" },
  { id: "rect", label: "Dikdörtgen", icon: "▭" },
  { id: "ellipse", label: "Elips", icon: "◯" },
  { id: "text", label: "Yazı", icon: "T" },
  { id: "formula", label: "Formül", icon: "∑" },
  { id: "eraser", label: "Silgi", icon: "⌫" },
];

interface Editor { kind: "text" | "formula"; x: number; y: number; value: string }

export function Whiteboard({ ops, canDraw, canClear, onOp, className, footer }: {
  ops: DrawableOp[];
  canDraw: boolean;
  /** Tahtayı temizleme yalnızca eğitmende. */
  canClear: boolean;
  onOp: (op: WhiteboardOp) => void;
  className?: string;
  footer?: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(WIDTHS[0].v);
  const [draft, setDraft] = useState<DrawableOp | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);

  const drag = useRef<{ op: DrawableOp; lastSent: number } | null>(null);
  const erasedInDrag = useRef(new Set<string>());
  const mine = useRef<string[]>([]); // geri al için kendi eklediklerim

  // Tahta boyutu: sabit oran, kapsayıcının genişliğine göre.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      setSize({ w, h: w / BOARD_ASPECT });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visible = useMemo(() => (draft ? applyOp(ops, draft) : ops), [ops, draft]);

  // Çizim: her değişiklikte tüm tahta yeniden çizilir (en fazla 3000 öğe).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(size.w * dpr)) {
      c.width = Math.round(size.w * dpr);
      c.height = Math.round(size.h * dpr);
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawOps(ctx, visible, size.w, size.h);
  }, [visible, size]);

  // Yetki geri alınırsa yarım kalan işleri bırak.
  useEffect(() => {
    if (!canDraw) { drag.current = null; setDraft(null); setEditor(null); }
  }, [canDraw]);

  const emit = (op: WhiteboardOp) => {
    if ("id" in op && !mine.current.includes(op.id)) mine.current.push(op.id);
    onOp(op);
  };

  const point = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))),
      y: round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))),
    };
  };

  function eraseAt(x: number, y: number) {
    const id = hitTest(ops, x, y, size.w, size.h);
    if (id && !erasedInDrag.current.has(id)) {
      erasedInDrag.current.add(id);
      emit({ type: "erase", targetId: id });
    }
  }

  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!canDraw || e.button !== 0) return;
    const { x, y } = point(e);
    if (tool === "text" || tool === "formula") {
      e.preventDefault(); // tarayıcı odağı canvas'a geri almasın; yazı kutusu odakta kalsın
      setEditor({ kind: tool, x, y, value: "" });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "eraser") {
      erasedInDrag.current.clear();
      eraseAt(x, y);
      drag.current = { op: { type: "stroke", id: "", points: [], color, width }, lastSent: 0 };
      return;
    }
    const op: DrawableOp = tool === "pen"
      ? { type: "stroke", id: newId(), points: [x, y], color, width }
      : { type: "shape", id: newId(), kind: tool, x1: x, y1: y, x2: x, y2: y, color, width };
    drag.current = { op, lastSent: 0 };
    setDraft(op);
  }

  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const { x, y } = point(e);
    if (tool === "eraser") { eraseAt(x, y); return; }

    if (d.op.type === "stroke") {
      const pts = d.op.points;
      if (pts[pts.length - 2] === x && pts[pts.length - 1] === y) return;
      let op: DrawableOp = { ...d.op, points: [...pts, x, y] };
      if (op.points.length > MAX_POINTS) {
        emit(op); // bu parçayı bitir, aynı yerden yeni parça başlat
        op = { ...op, id: newId(), points: [x, y] };
        d.lastSent = 0;
      }
      d.op = op;
    } else if (d.op.type === "shape") {
      d.op = { ...d.op, x2: x, y2: y };
    }
    setDraft(d.op);

    // Çizgi çizilirken karşı taraf da canlı görsün (aynı id ile güncelleme).
    const now = performance.now();
    if (d.op.type === "stroke" && now - d.lastSent > SEND_EVERY_MS) {
      d.lastSent = now;
      emit(d.op);
    }
  }

  function onUp() {
    const d = drag.current;
    drag.current = null;
    if (!d || tool === "eraser") return;
    const op = d.op;
    if (op.type === "shape" && Math.abs(op.x2 - op.x1) + Math.abs(op.y2 - op.y1) < 0.005) {
      setDraft(null); // tıklama: şekil oluşturma
      return;
    }
    emit(op);
    setDraft(null);
  }

  function commitEditor() {
    if (!editor) return;
    const value = editor.value.trim();
    if (value) {
      emit(editor.kind === "text"
        ? { type: "text", id: newId(), x: editor.x, y: editor.y, text: value, color, size: TEXT_SIZE }
        : { type: "formula", id: newId(), x: editor.x, y: editor.y, latex: value, color, size: FORMULA_SIZE });
    }
    setEditor(null);
  }

  function undo() {
    while (mine.current.length) {
      const id = mine.current.pop()!;
      if (ops.some((o) => o.id === id)) { onOp({ type: "erase", targetId: id }); return; }
    }
  }

  const cursor = !canDraw ? "cursor-default" : tool === "text" ? "cursor-text" : tool === "eraser" ? "cursor-cell" : "cursor-crosshair";

  return (
    <div className={cx("flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200", className)}>
      {canDraw ? (
        <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 px-2 py-1.5">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              title={t.label}
              aria-label={t.label}
              aria-pressed={tool === t.id}
              onClick={() => { setTool(t.id); setEditor(null); }}
              className={cx("grid size-8 place-items-center rounded-md text-base", tool === t.id ? "bg-brand-700 text-white" : "text-stone-700 hover:bg-stone-100")}
            >
              {t.icon}
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-stone-200" />
          {COLORS.map((c) => (
            <button
              key={c}
              aria-label={`Renk ${c}`}
              onClick={() => setColor(c)}
              className={cx("size-6 rounded-full ring-2 ring-offset-1", color === c ? "ring-stone-700" : "ring-transparent")}
              style={{ background: c }}
            />
          ))}
          <span className="mx-1 h-6 w-px bg-stone-200" />
          {WIDTHS.map((wd) => (
            <button
              key={wd.v}
              title={wd.label}
              aria-label={`Kalınlık: ${wd.label}`}
              onClick={() => setWidth(wd.v)}
              className={cx("grid size-8 place-items-center rounded-md", width === wd.v ? "bg-stone-200" : "hover:bg-stone-100")}
            >
              <span className="rounded-full bg-stone-800" style={{ width: 14, height: Math.max(2, wd.v / 2) }} />
            </button>
          ))}
          <span className="ml-auto flex gap-1">
            <button onClick={undo} className="rounded-md px-2 py-1 text-sm text-stone-700 hover:bg-stone-100">Geri al</button>
            {canClear && (
              <button
                onClick={() => { if (window.confirm("Tahta herkes için temizlensin mi?")) onOp({ type: "clear" }); }}
                className="rounded-md px-2 py-1 text-sm text-rose-700 hover:bg-rose-50"
              >
                Temizle
              </button>
            )}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 border-b border-stone-200 px-3 py-2.5 text-sm text-stone-500">
          <span className="font-semibold text-stone-700">Tahta</span>
          <span>· Yalnızca izliyorsunuz. Eğitmen kalem verirse siz de yazabilirsiniz.</span>
        </div>
      )}

      <div ref={wrapRef} className="relative w-full" style={{ height: size.h || undefined, containerType: "inline-size" }}>
        <canvas
          ref={canvasRef}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-label="Dijital tahta"
          className={cx("absolute inset-0 size-full touch-none bg-[radial-gradient(circle,#e7e5e4_1px,transparent_1px)] [background-size:24px_24px]", cursor)}
        />

        {/* Yazı ve formüller HTML katmanında; boyutları tahta genişliğine göre ölçeklenir. */}
        {visible.map((op) => (op.type === "text" || op.type === "formula") && (
          <div
            key={op.id}
            onClick={() => canDraw && tool === "eraser" && emit({ type: "erase", targetId: op.id })}
            className={cx(
              "absolute -translate-y-1/2 whitespace-pre leading-tight",
              canDraw && tool === "eraser" ? "cursor-pointer rounded hover:bg-rose-100/70 hover:outline hover:outline-rose-400" : "pointer-events-none",
            )}
            style={{ left: `${op.x * 100}%`, top: `${op.y * 100}%`, color: op.color, fontSize: `calc(${op.size} * 0.1cqw)` }}
          >
            {op.type === "text" ? op.text : <Formula latex={op.latex} />}
          </div>
        ))}

        {editor && (
          <TextEditor editor={editor} onChange={(value) => setEditor({ ...editor, value })} onCommit={commitEditor} onCancel={() => setEditor(null)} color={color} />
        )}
      </div>
      {footer}
    </div>
  );
}

function Formula({ latex }: { latex: string }) {
  // KaTeX çıktısı güvenli HTML üretir (trust: false varsayılan); hatalı formül kırmızı gösterilir.
  const html = useMemo(() => katex.renderToString(latex, { throwOnError: false, displayMode: false }), [latex]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function TextEditor({ editor, onChange, onCommit, onCancel, color }: {
  editor: Editor; onChange: (v: string) => void; onCommit: () => void; onCancel: () => void; color: string;
}) {
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); onCommit(); }
    if (e.key === "Escape") onCancel();
  };
  const isFormula = editor.kind === "formula";
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { inputRef.current?.focus(); }, [editor.x, editor.y]);
  return (
    <div
      className="absolute z-10 w-72 rounded-xl bg-white p-2 shadow-lg ring-1 ring-stone-300"
      style={{ left: `min(${editor.x * 100}%, calc(100% - 18rem))`, top: `min(${editor.y * 100}%, calc(100% - 7rem))` }}
    >
      <input
        ref={inputRef}
        value={editor.value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        placeholder={isFormula ? "LaTeX, örn. \\frac{-3}{4} + \\frac{2}{5}" : "Yazınızı girin"}
        className="w-full rounded-md border border-stone-300 px-2 py-1.5 font-mono text-sm focus:border-brand-600 focus:outline-none"
      />
      {isFormula && editor.value.trim() && (
        <div className="mt-2 overflow-x-auto rounded-md bg-stone-50 px-2 py-1 text-lg" style={{ color }}>
          <Formula latex={editor.value} />
        </div>
      )}
      <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
        <span>Enter: ekle · Esc: vazgeç</span>
        <button onClick={onCommit} className="rounded-md bg-brand-700 px-2 py-1 font-semibold text-white">Ekle</button>
      </div>
    </div>
  );
}
