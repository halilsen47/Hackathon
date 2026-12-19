// Jitsi görüntülü görüşme, Jitsi IFrame API ile (frontend-guide §6.5).
// Düz <iframe> yerine API kullanılır: ekrandan çıkarken "hangup" + dispose çağrılır, böylece
// odada "hayalet" katılımcı kalmaz ve tekrar katılınca görüntüler çoğalmaz.
import { useEffect, useRef, useState } from "react";

interface JitsiApi {
  executeCommand(command: string, ...args: unknown[]): void;
  addListener(event: string, fn: (...args: unknown[]) => void): void;
  dispose(): void;
}
type JitsiCtor = new (domain: string, options: Record<string, unknown>) => JitsiApi;
declare global {
  interface Window { JitsiMeetExternalAPI?: JitsiCtor }
}

const scriptLoads = new Map<string, Promise<JitsiCtor>>();

function loadJitsi(domain: string): Promise<JitsiCtor> {
  if (window.JitsiMeetExternalAPI) return Promise.resolve(window.JitsiMeetExternalAPI);
  let p = scriptLoads.get(domain);
  if (!p) {
    p = new Promise<JitsiCtor>((resolve, reject) => {
      const timer = window.setTimeout(() => { scriptLoads.delete(domain); reject(new Error("Jitsi zaman aşımı")); }, 10000);
      const s = document.createElement("script");
      s.src = `https://${domain}/external_api.js`;
      s.async = true;
      s.onload = () => {
        window.clearTimeout(timer);
        if (window.JitsiMeetExternalAPI) resolve(window.JitsiMeetExternalAPI);
        else reject(new Error("Jitsi yüklenemedi"));
      };
      s.onerror = () => { window.clearTimeout(timer); scriptLoads.delete(domain); reject(new Error("Jitsi yüklenemedi")); };
      document.head.appendChild(s);
    });
    scriptLoads.set(domain, p);
  }
  return p;
}

/** "https://meet.jit.si/EsitEgitim-abc" → { domain: "meet.jit.si", room: "EsitEgitim-abc" } */
function parseMeetingUrl(url: string): { domain: string; room: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !u.host) return null;
    const room = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
    return room ? { domain: u.host, room } : null;
  } catch {
    return null;
  }
}

export function JitsiFrame({ url, displayName, className }: { url: string; displayName?: string; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const target = parseMeetingUrl(url);
  const domain = target?.domain;
  const room = target?.room;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !domain || !room) return;
    let api: JitsiApi | null = null;
    let cancelled = false;

    loadJitsi(domain)
      .then((Ctor) => {
        if (cancelled) return;
        host.innerHTML = ""; // aynı kutuda yalnızca tek görüşme olsun
        api = new Ctor(domain, {
          roomName: room,
          parentNode: host,
          width: "100%",
          height: "100%",
          lang: "tr",
          userInfo: displayName ? { displayName } : undefined,
          configOverwrite: {
            prejoinPageEnabled: false,      // doğrudan odaya gir
            prejoinConfig: { enabled: false },
            disableDeepLinking: true,       // telefonda uygulamaya yönlendirmesin
            startWithAudioMuted: false,
            startWithVideoMuted: false,
          },
          interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_CHROME_EXTENSION_BANNER: false },
        });
      })
      .catch(() => { if (!cancelled) setFailed(true); });

    return () => {
      cancelled = true;
      if (api) {
        try { api.executeCommand("hangup"); } catch { /* zaten kapalı */ }
        api.dispose();
      }
    };
  }, [domain, room, displayName]);

  if (!target || failed) {
    return (
      <div className={className}>
        <div className="grid size-full place-items-center p-6 text-center text-sm text-stone-300">
          <div>
            <p>Görüntülü görüşme sayfaya yüklenemedi.</p>
            <a href={url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-white underline">Yeni sekmede aç ↗</a>
          </div>
        </div>
      </div>
    );
  }
  return <div ref={hostRef} className={className} />;
}
