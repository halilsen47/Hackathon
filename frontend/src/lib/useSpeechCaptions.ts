// Eğitmenin tarayıcısında konuşma tanıma (frontend-guide §6.5 "Altyazı").
// Web Speech API: Chrome ve Edge'de çalışır (Firefox/Safari'de yok). Ses Google'ın sunucularında işlenir.
// Her sonuç onResult ile verilir: ara sonuç isFinal=false, kesin sonuç isFinal=true.
// latencyMs: bir cümlenin ilk ara sonucu ile kesin sonucu arasındaki süre.
import { useEffect, useRef, useState } from "react";

interface SpeechResultLike { isFinal: boolean; 0: { transcript: string } }
interface SpeechEventLike { resultIndex: number; results: ArrayLike<SpeechResultLike> }
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => typeof window !== "undefined" && getCtor() !== null;

export type SpeechStatus = "off" | "listening" | "unsupported" | "denied" | "error";

export function useSpeechCaptions(
  enabled: boolean,
  onResult: (text: string, isFinal: boolean, latencyMs: number | null) => void,
): SpeechStatus {
  const [status, setStatus] = useState<SpeechStatus>(() => (speechSupported() ? "off" : "unsupported"));
  const cb = useRef(onResult);
  useEffect(() => { cb.current = onResult; });

  useEffect(() => {
    const Ctor = getCtor();
    if (!enabled || !Ctor) return;

    let stopped = false;
    let firstInterimAt: number | null = null;
    const rec = new Ctor();
    rec.lang = "tr-TR";
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (!text) continue;
        if (r.isFinal) {
          const latency = firstInterimAt != null ? Math.round(performance.now() - firstInterimAt) : null;
          firstInterimAt = null;
          cb.current(text, true, latency);
        } else {
          if (firstInterimAt == null) firstInterimAt = performance.now();
          cb.current(text, false, null);
        }
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { stopped = true; setStatus("denied"); }
      else if (e.error !== "no-speech" && e.error !== "aborted") setStatus("error");
    };
    // Chrome sessizlikten sonra dinlemeyi bitirir: kapatılmadıkça yeniden başlat.
    rec.onend = () => {
      if (stopped) return;
      try { rec.start(); } catch { /* zaten çalışıyor */ }
    };

    try {
      rec.start();
      setStatus("listening");
    } catch {
      setStatus("error");
    }

    return () => {
      stopped = true;
      rec.onend = null;
      try { rec.abort(); } catch { /* yok say */ }
      setStatus("off");
    };
  }, [enabled]);

  return enabled ? status : status === "unsupported" ? "unsupported" : "off";
}
