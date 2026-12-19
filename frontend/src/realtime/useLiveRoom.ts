// Canlı oturum odası (frontend-guide §5 "Canlı oturum odası"): katılma, tahta senkronu, kalem yetkisi.
// Oda anlık soru oturumu ve açık ders için aynıdır; sessionId ile çalışır.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Caption, DrawableOp, PaceWarning, RoomMember, RoomSnapshot, WhiteboardOp } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { applyOp, buildBoard } from "../lib/whiteboard";
import { hubErrorMessage, useHubEvent, useHubInvoke, useRealtimeState } from "./RealtimeContext";

export interface LiveRoom {
  joined: boolean;
  /** Bu kullanıcı oturumun eğitmeni mi. */
  isHost: boolean;
  canDraw: boolean;
  members: RoomMember[];
  board: DrawableOp[];
  captionsEnabled: boolean;
  ended: boolean;
  error: string | null;
  clearError: () => void;
  /** Tahtaya işlem: kendi tahtana hemen uygular, odadakilere gönderir. */
  draw: (op: WhiteboardOp) => void;
  /** Yalnızca eğitmen: öğrenciye kalem ver / geri al. */
  setDrawPermission: (studentId: string, canDraw: boolean) => Promise<void>;
  /** Kesinleşmiş altyazılar (son 50) ve konuşulmakta olan ara sonuç. */
  captions: Caption[];
  interim: Caption | null;
  /** Konuşma tanımanın ürettiği metni odaya gönderir (ara sonuçlar seyreltilir). */
  sendCaption: (text: string, isFinal: boolean, latencyMs: number | null) => void;
  /** Eğitmene "yavaşlayın" uyarısı; birkaç saniye sonra kendiliğinden kalkar. */
  paceWarning: PaceWarning | null;
}

const MAX_CAPTIONS = 50;
const INTERIM_EVERY_MS = 300; // sunucu sınırı: saniyede 5 altyazı
const PACE_BANNER_MS = 5000;

export function useLiveRoom(sessionId: string | null): LiveRoom {
  const { user } = useAuth();
  const invoke = useHubInvoke();
  const hub = useRealtimeState();
  const [snap, setSnap] = useState<Pick<RoomSnapshot, "role" | "captionsEnabled"> | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [board, setBoard] = useState<DrawableOp[]>([]);
  const [canDraw, setCanDraw] = useState(false);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [interim, setInterim] = useState<Caption | null>(null);
  const [paceWarning, setPaceWarning] = useState<PaceWarning | null>(null);
  const joinedFor = useRef<string | null>(null);
  const lastInterimSent = useRef(0);

  const join = useCallback(async () => {
    if (!sessionId) return;
    try {
      const s = await invoke<RoomSnapshot>("JoinSession", sessionId);
      joinedFor.current = sessionId;
      setSnap({ role: s.role, captionsEnabled: s.captionsEnabled });
      setMembers(s.members);
      setCanDraw(s.canDraw);
      setBoard(buildBoard(s.whiteboard)); // geç katılan da tahtanın son halini görür
      setCaptions(s.captions.filter((c) => c.isFinal).slice(-MAX_CAPTIONS));
      setError(null);
    } catch (err) {
      joinedFor.current = null;
      setError(hubErrorMessage(err));
    }
  }, [invoke, sessionId]);

  // Bağlantı hazır olunca odaya gir; ekrandan çıkarken odadan ayrıl.
  useEffect(() => {
    if (!sessionId || hub !== "connected" || joinedFor.current === sessionId) return;
    void join();
  }, [sessionId, hub, join]);

  useEffect(() => () => {
    if (joinedFor.current) {
      invoke("LeaveSession", joinedFor.current).catch(() => {});
      joinedFor.current = null;
    }
  }, [invoke, sessionId]);

  // Kopup yeniden bağlanınca odaya tekrar gir ve tahtayı anlık görüntüden yeniden kur.
  useHubEvent("reconnected", () => { joinedFor.current = null; void join(); });

  useHubEvent("whiteboardOp", (e) => {
    if (e.sessionId === sessionId) setBoard((b) => applyOp(b, e.op));
  });
  useHubEvent("roomMembers", (e) => {
    if (e.sessionId !== sessionId) return;
    setMembers(e.members);
    const me = e.members.find((m) => m.userId === user?.id);
    if (me) setCanDraw(me.canDraw);
  });
  useHubEvent("drawPermissionChanged", (e) => {
    if (e.sessionId === sessionId && e.studentId === user?.id) setCanDraw(e.canDraw);
  });
  useHubEvent("captionReceived", (c) => {
    if (c.sessionId !== sessionId) return;
    if (c.isFinal) {
      setCaptions((list) => [...list, c].slice(-MAX_CAPTIONS));
      setInterim((cur) => (cur?.speakerId === c.speakerId ? null : cur));
    } else {
      setInterim(c);
    }
  });
  useHubEvent("paceWarning", (w) => {
    if (w.sessionId === sessionId) setPaceWarning(w);
  });
  useEffect(() => {
    if (!paceWarning) return;
    const id = window.setTimeout(() => setPaceWarning(null), PACE_BANNER_MS);
    return () => window.clearTimeout(id);
  }, [paceWarning]);

  useHubEvent("sessionEnded", (e) => {
    if (e.sessionId === sessionId) setEnded(true);
  });

  const draw = useCallback((op: WhiteboardOp) => {
    if (!sessionId) return;
    setBoard((b) => applyOp(b, op)); // gönderen kendi işlemini sunucudan geri almaz
    invoke("DrawWhiteboard", sessionId, op).catch((err) => setError(hubErrorMessage(err)));
  }, [invoke, sessionId]);

  const setDrawPermission = useCallback(async (studentId: string, value: boolean) => {
    if (!sessionId) return;
    try {
      await invoke("SetDrawPermission", sessionId, studentId, value);
    } catch (err) {
      setError(hubErrorMessage(err));
    }
  }, [invoke, sessionId]);

  const sendCaption = useCallback((text: string, isFinal: boolean, latencyMs: number | null) => {
    if (!sessionId || !user) return;
    const now = performance.now();
    if (!isFinal && now - lastInterimSent.current < INTERIM_EVERY_MS) return;
    lastInterimSent.current = isFinal ? 0 : now;

    // Gönderen kendi altyazısını sunucudan geri almaz: kendi ekranına kendisi ekler.
    const mine: Caption = {
      sessionId, speakerId: user.id, speakerName: user.fullName, text, isFinal, at: new Date().toISOString(),
    };
    if (isFinal) { setCaptions((l) => [...l, mine].slice(-MAX_CAPTIONS)); setInterim(null); }
    else setInterim(mine);

    invoke("SendCaption", sessionId, text, isFinal, latencyMs).catch((err) => {
      const msg = hubErrorMessage(err);
      if (!/çok sık/i.test(msg)) setError(msg); // seyrek oran aşımı sessizce geçilir
    });
  }, [invoke, sessionId, user]);

  return {
    joined: snap !== null,
    isHost: snap?.role === "Volunteer",
    canDraw,
    members,
    board,
    captionsEnabled: snap?.captionsEnabled ?? false,
    ended,
    error,
    clearError: () => setError(null),
    draw,
    setDrawPermission,
    captions,
    interim,
    sendCaption,
    paceWarning,
  };
}
