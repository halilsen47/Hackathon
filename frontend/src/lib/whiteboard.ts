// Tahta işlemlerinin saf (React'siz) mantığı: listeye uygulama, canvas'a çizme, silgi için isabet testi.
// Koordinatlar 0-1 arası; width/size tahta genişliğinin 1/1000'i cinsinden (bkz. api/types.ts).
import type { DrawableOp, WhiteboardOp } from "../api/types";

export const BOARD_ASPECT = 16 / 10; // her ekranda aynı oran: normalize koordinatlar bozulmasın

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 4 basamak yeterli hassasiyet; gönderilen JSON'u küçültür (işlem başına 16 KB sınırı var). */
export const round = (n: number) => Math.round(n * 10000) / 10000;

/** Bir işlemi tahta listesine uygular (backend'deki LiveRoomStore ile aynı kural). */
export function applyOp(list: DrawableOp[], op: WhiteboardOp): DrawableOp[] {
  switch (op.type) {
    case "clear":
      return [];
    case "erase":
      return list.filter((o) => o.id !== op.targetId);
    default: {
      const i = list.findIndex((o) => o.id === op.id);
      if (i < 0) return [...list, op];
      const next = list.slice();
      next[i] = op;
      return next;
    }
  }
}

/** Snapshot'taki işlemleri sırayla uygulayarak tahtanın son halini kurar. */
export function buildBoard(ops: WhiteboardOp[]): DrawableOp[] {
  return ops.reduce<DrawableOp[]>((acc, op) => applyOp(acc, op), []);
}

/** Canvas'a stroke ve shape işlemlerini çizer. Yazı ve formül HTML katmanında gösterilir. */
export function drawOps(ctx: CanvasRenderingContext2D, ops: DrawableOp[], w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const op of ops) {
    if (op.type === "stroke") {
      const p = op.points;
      if (p.length < 2) continue;
      ctx.strokeStyle = op.color;
      ctx.lineWidth = Math.max(1, (op.width * w) / 1000);
      ctx.beginPath();
      ctx.moveTo(p[0] * w, p[1] * h);
      if (p.length === 2) ctx.lineTo(p[0] * w + 0.01, p[1] * h); // tek nokta: küçük bir benek
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * w, p[i + 1] * h);
      ctx.stroke();
    } else if (op.type === "shape") {
      drawShape(ctx, op, w, h);
    }
  }
}

function drawShape(ctx: CanvasRenderingContext2D, op: Extract<DrawableOp, { type: "shape" }>, w: number, h: number) {
  const x1 = op.x1 * w, y1 = op.y1 * h, x2 = op.x2 * w, y2 = op.y2 * h;
  ctx.strokeStyle = op.color;
  ctx.lineWidth = Math.max(1, (op.width * w) / 1000);
  ctx.beginPath();
  switch (op.kind) {
    case "line":
    case "arrow": {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      if (op.kind === "arrow") {
        const a = Math.atan2(y2 - y1, x2 - x1);
        const len = Math.max(10, ctx.lineWidth * 4);
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - len * Math.cos(a - Math.PI / 7), y2 - len * Math.sin(a - Math.PI / 7));
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - len * Math.cos(a + Math.PI / 7), y2 - len * Math.sin(a + Math.PI / 7));
      }
      break;
    }
    case "rect":
      ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      break;
    case "ellipse":
      ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
      break;
  }
  ctx.stroke();
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Silgi: noktanın üstündeki en üstteki çizgi/şekil (piksel cinsinden tol mesafesi içinde).
 * Yazı ve formüller HTML katmanında tıklanarak silinir.
 */
export function hitTest(ops: DrawableOp[], x: number, y: number, w: number, h: number, tol = 10): string | null {
  const px = x * w, py = y * h;
  for (let k = ops.length - 1; k >= 0; k--) {
    const op = ops[k];
    if (op.type === "stroke") {
      const p = op.points;
      const t = tol + (op.width * w) / 2000;
      if (p.length === 2 && Math.hypot(px - p[0] * w, py - p[1] * h) < t) return op.id;
      for (let i = 2; i < p.length; i += 2) {
        if (distToSegment(px, py, p[i - 2] * w, p[i - 1] * h, p[i] * w, p[i + 1] * h) < t) return op.id;
      }
    } else if (op.type === "shape") {
      const x1 = op.x1 * w, y1 = op.y1 * h, x2 = op.x2 * w, y2 = op.y2 * h;
      if (op.kind === "line" || op.kind === "arrow") {
        if (distToSegment(px, py, x1, y1, x2, y2) < tol) return op.id;
      } else if (op.kind === "rect") {
        const l = Math.min(x1, x2), r = Math.max(x1, x2), tp = Math.min(y1, y2), b = Math.max(y1, y2);
        const nearX = px > l - tol && px < r + tol, nearY = py > tp - tol && py < b + tol;
        if (nearX && nearY && (Math.abs(px - l) < tol || Math.abs(px - r) < tol || Math.abs(py - tp) < tol || Math.abs(py - b) < tol)) return op.id;
      } else {
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2 || 1, ry = Math.abs(y2 - y1) / 2 || 1;
        const d = Math.hypot((px - cx) / rx, (py - cy) / ry);
        if (Math.abs(d - 1) * Math.min(rx, ry) < tol) return op.id;
      }
    }
  }
  return null;
}
