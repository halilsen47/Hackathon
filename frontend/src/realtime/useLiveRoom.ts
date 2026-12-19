// Canlı oturum odası (frontend-guide §5 "Canlı oturum odası"): katılma, tahta senkronu, kalem yetkisi.
// Oda anlık soru oturumu ve açık ders için aynıdır; sessionId ile çalışır.
import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawableOp, RoomMember, RoomSnapshot, WhiteboardOp } from "../api/types";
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
}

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
  const joinedFor = useRef<string | null>(null);

  const join = useCallback(async () => {
    if (!sessionId) return;
    try {
      const s = await invoke<RoomSnapshot>("JoinSession", sessionId);
      joinedFor.current = sessionId;
      setSnap({ role: s.role, captionsEnabled: s.captionsEnabled });
      setMembers(s.members);
      setCanDraw(s.canDraw);
      setBoard(buildBoard(s.whiteboard)); // geç katılan da tahtanın son halini görür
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
  };
}
