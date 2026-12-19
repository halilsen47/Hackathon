// SignalR bağlantısı (frontend-guide §5). Girişte açılır, çıkışta kapanır.
// Sayfalar olayları useHubEvent ile dinler, sunucu metotlarını useHubInvoke ile çağırır.
// Bağlantı koparsa "reconnected" olayıyla kendi durumlarını yeniden yükler (ör. JoinSession tekrar).
import * as signalR from "@microsoft/signalr";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_URL, tokenStore } from "../api/http";
import type {
  Caption, IncomingOffer, LessonEvent, Need, OfferWithdrawnEvent, PaceWarning, PresenceChangedEvent,
  PrivateRequest, Question, RoomMember, WhiteboardOp,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";

export interface HubEvents {
  // Bildirimler
  questionOffered: IncomingOffer;
  offerWithdrawn: OfferWithdrawnEvent;
  questionUpdated: Question;
  presenceChanged: PresenceChangedEvent;
  lessonStarted: LessonEvent;
  lessonCancelled: LessonEvent;
  privateRequestUpdated: PrivateRequest;
  donationUpdated: Need;
  // Canlı oturum odası
  roomMembers: { sessionId: string; members: RoomMember[] };
  captionReceived: Caption;
  whiteboardOp: { sessionId: string; by: string; op: WhiteboardOp };
  drawPermissionChanged: { sessionId: string; studentId: string; canDraw: boolean };
  paceWarning: PaceWarning;
  sessionEnded: { sessionId: string };
  /** Bağlantı koptuktan sonra yeniden kuruldu: durumu REST / JoinSession ile toparlayın. */
  reconnected: void;
}
type EventName = keyof HubEvents;
type Listener<K extends EventName> = (payload: HubEvents[K]) => void;

const SERVER_EVENTS: Exclude<EventName, "reconnected">[] = [
  "questionOffered", "offerWithdrawn", "questionUpdated", "presenceChanged", "lessonStarted", "lessonCancelled",
  "privateRequestUpdated", "donationUpdated",
  "roomMembers", "captionReceived", "whiteboardOp", "drawPermissionChanged", "paceWarning", "sessionEnded",
];

export type HubState = "disconnected" | "connecting" | "connected" | "reconnecting";

type Invoke = <T = unknown>(method: string, ...args: unknown[]) => Promise<T>;

interface RealtimeValue {
  state: HubState;
  subscribe: <K extends EventName>(event: K, fn: Listener<K>) => () => void;
  invoke: Invoke;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);

/**
 * Hub hataları "An unexpected error occurred invoking 'X' on the server. HubException: <mesaj>"
 * biçiminde gelir; kullanıcıya yalnızca Türkçe mesaj kısmı gösterilir.
 */
export function hubErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const i = msg.indexOf("HubException: ");
  if (i >= 0) return msg.slice(i + "HubException: ".length);
  if (/connection|not in the 'Connected' State/i.test(msg)) return "Anlık bağlantı yok; yeniden bağlanılıyor…";
  return "İşlem gerçekleştirilemedi.";
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [state, setState] = useState<HubState>("disconnected");
  const listeners = useRef(new Map<EventName, Set<(p: unknown) => void>>());
  const connRef = useRef<signalR.HubConnection | null>(null);

  useEffect(() => {
    if (!token) return;
    const emit = (event: EventName, payload?: unknown) =>
      listeners.current.get(event)?.forEach((fn) => fn(payload));

    const conn = new signalR.HubConnectionBuilder()
      .withUrl(`${API_URL}/hubs/notifications`, {
        accessTokenFactory: () => tokenStore.get()?.accessToken ?? "",
      })
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();
    connRef.current = conn;

    for (const ev of SERVER_EVENTS) conn.on(ev, (payload: unknown) => emit(ev, payload));
    conn.onreconnecting(() => setState("reconnecting"));
    conn.onreconnected(() => { setState("connected"); emit("reconnected"); });
    conn.onclose(() => setState("disconnected"));

    let cancelled = false;
    setState("connecting");
    conn.start()
      .then(() => { if (!cancelled) setState("connected"); })
      .catch(() => { if (!cancelled) setState("disconnected"); });

    return () => {
      cancelled = true;
      connRef.current = null;
      void conn.stop();
      setState("disconnected");
    };
  }, [token]);

  const subscribe = useCallback<RealtimeValue["subscribe"]>((event, fn) => {
    let set = listeners.current.get(event);
    if (!set) listeners.current.set(event, (set = new Set()));
    const f = fn as (p: unknown) => void;
    set.add(f);
    return () => { set.delete(f); };
  }, []);

  const invoke = useCallback<Invoke>((method, ...args) => {
    const conn = connRef.current;
    if (!conn || conn.state !== signalR.HubConnectionState.Connected) {
      return Promise.reject(new Error("connection not in the 'Connected' State"));
    }
    return conn.invoke(method, ...args);
  }, []);

  const value = useMemo(() => ({ state, subscribe, invoke }), [state, subscribe, invoke]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtimeState(): HubState {
  return useContext(RealtimeContext)?.state ?? "disconnected";
}

/** Hub metodu çağırır (JoinSession, DrawWhiteboard...). Hatalar için hubErrorMessage kullanın. */
export function useHubInvoke(): Invoke {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useHubInvoke, RealtimeProvider içinde kullanılmalı");
  return ctx.invoke;
}

/** SignalR olayını dinler. Handler her render'da değişebilir; son hali çağrılır. */
export function useHubEvent<K extends EventName>(event: K, handler: Listener<K>) {
  const subscribe = useContext(RealtimeContext)?.subscribe;
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => {
    if (!subscribe) return;
    return subscribe(event, (p) => ref.current(p));
  }, [subscribe, event]);
}
