// Oturum odası (frontend-guide §6.5): görüntü + dijital tahta + altyazı şeridi.
// Görüntülü görüşme backend'in ürettiği Jitsi linkiyle çalışır.
// Tahta ve canlı altyazı backend'de henüz yok (adım 4): yerleşim hazır, içerik mock.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { questionApi } from "../../api/endpoints";
import { errorMessage } from "../../api/http";
import type { Question } from "../../api/types";
import { homePathFor, useAuth } from "../../auth/AuthContext";
import { Alert, Badge, Button, ComingSoon, Spinner } from "../../components/ui";
import { cx } from "../../lib/cx";
import { useHubEvent } from "../../realtime/RealtimeContext";
import { setActiveSession } from "../../lib/activeSession";

export function SessionRoom() {
  const { questionId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const isVolunteer = user?.roles.includes("Volunteer") ?? false;

  useEffect(() => {
    questionApi.get(questionId).then(setQ).catch((e) => setError(errorMessage(e)));
  }, [questionId]);

  useHubEvent("questionUpdated", (u) => { if (u.id === questionId) setQ(u); });

  const leave = () => {
    if (isVolunteer) setActiveSession(null);
    navigate(homePathFor(user), { replace: true });
  };

  // Karşı taraf bitirirse herkes ana sayfaya döner.
  const done = q?.status === "Completed" || q?.status === "Cancelled";
  useEffect(() => {
    if (!done) return;
    if (isVolunteer) setActiveSession(null);
    const id = window.setTimeout(() => navigate(homePathFor(user), { replace: true }), 2500);
    return () => window.clearTimeout(id);
  }, [done, isVolunteer, navigate, user]);

  async function finish() {
    setEnding(true);
    try {
      await questionApi.complete(questionId);
      leave();
    } catch (err) {
      setError(errorMessage(err));
      setEnding(false);
    }
  }

  if (error && !q) return <Alert>{error}</Alert>;
  if (!q) return <Spinner label="Oturum yükleniyor" />;
  const s = q.session;
  if (!s) return <Alert tone="amber">Bu soru için henüz bir oturum başlamadı.</Alert>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">{s.title || q.topicName || "Soru çözümü"}</h1>
          <p className="text-sm text-stone-500">
            {isVolunteer ? `Öğrenci: ${s.studentName}` : `Eğitmen: ${s.volunteerName}`}
            {q.subject && <> · {q.subject}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {s.captionsEnabled && <Badge tone="amber">Altyazı açık</Badge>}
          {done ? <Badge tone="green">Oturum bitti, yönlendiriliyorsunuz…</Badge>
            : <Button variant="danger" loading={ending} onClick={finish}>Oturumu bitir</Button>}
        </div>
      </div>

      {isVolunteer && s.captionsEnabled && (
        <Alert tone="amber">Bu öğrenci altyazı kullanıyor; tane tane ve biraz yavaş konuşun.</Alert>
      )}
      {error && <Alert>{error}</Alert>}

      <details className="rounded-lg bg-white px-4 py-2 text-sm ring-1 ring-stone-200">
        <summary className="cursor-pointer font-medium text-stone-600">Soru</summary>
        <p className="mt-2 text-stone-700">{q.text}</p>
      </details>

      <div className="grid gap-4 lg:grid-cols-5">
        <VideoPanel url={s.meetingUrl} className="lg:col-span-2" />
        <Whiteboard className="lg:col-span-3" />
      </div>

      {s.captionsEnabled && <CaptionStrip />}
    </div>
  );
}

function VideoPanel({ url, className }: { url: string | null; className?: string }) {
  return (
    <div className={cx("flex flex-col overflow-hidden rounded-2xl bg-stone-900 ring-1 ring-stone-800", className)}>
      {url ? (
        <iframe
          title="Görüntülü görüşme"
          src={url}
          allow="camera; microphone; display-capture; fullscreen; autoplay"
          className="aspect-video w-full flex-1 lg:aspect-auto lg:min-h-[420px]"
        />
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-sm text-stone-400">Görüşme bağlantısı oluşturulmadı.</div>
      )}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="px-4 py-2 text-xs text-stone-300 hover:text-white">
          Görüntü açılmazsa yeni sekmede aç ↗
        </a>
      )}
    </div>
  );
}

/** Basit kalem tahtası. TODO(backend): çizimleri oturumdakilere anlık yansıtma (adım 4). */
function Whiteboard({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [color, setColor] = useState("#1c1917");

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const resize = () => {
      const r = c.getBoundingClientRect();
      const snapshot = c.width ? c.toDataURL() : null;
      c.width = r.width * devicePixelRatio;
      c.height = r.height * devicePixelRatio;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.scale(devicePixelRatio, devicePixelRatio);
      if (snapshot) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = snapshot; }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const [x, y] = pos(e);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    ctx.lineWidth = tool === "eraser" ? 24 : 3;
    ctx.strokeStyle = color;
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const up = () => { drawing.current = false; };
  const clear = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
  };

  return (
    <div className={cx("flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-3 py-2">
        <span className="mr-1 text-sm font-semibold text-stone-700">Tahta</span>
        {["#1c1917", "#0f766e", "#2563eb", "#dc2626"].map((c) => (
          <button
            key={c}
            aria-label="Kalem rengi"
            onClick={() => { setColor(c); setTool("pen"); }}
            className={cx("size-6 rounded-full ring-2 ring-offset-1", tool === "pen" && color === c ? "ring-stone-800" : "ring-transparent")}
            style={{ background: c }}
          />
        ))}
        <Button variant={tool === "eraser" ? "secondary" : "ghost"} className="px-2 py-1" onClick={() => setTool("eraser")}>Silgi</Button>
        <Button variant="ghost" className="px-2 py-1" onClick={clear}>Temizle</Button>
        <span className="ml-auto"><ComingSoon>karşı tarafa yansıma</ComingSoon></span>
      </div>
      <canvas
        ref={canvasRef}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="min-h-[420px] w-full flex-1 touch-none cursor-crosshair bg-[radial-gradient(circle,#e7e5e4_1px,transparent_1px)] [background-size:20px_20px]"
      />
    </div>
  );
}

/** TODO(backend): canlı altyazı akışı ve "daha yavaş konuşun" uyarısı (adım 4). */
function CaptionStrip() {
  return (
    <div className="rounded-2xl bg-stone-900 px-6 py-4 text-center">
      <p className="text-lg text-white/90">Canlı altyazı burada görünecek.</p>
      <div className="mt-2"><ComingSoon>canlı altyazı</ComingSoon></div>
    </div>
  );
}
