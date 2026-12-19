// SignalR bağlantısı (frontend-guide §5). Girişte açılır, çıkışta kapanır.
// Sayfalar olayları useHubEvent ile dinler; bağlantı koparsa "reconnected" olayıyla
// kendi durumlarını REST'ten yeniden yükler.
import * as signalR from "@microsoft/signalr";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_URL, tokenStore } from "../api/http";
import type { IncomingOffer, OfferWithdrawnEvent, PresenceChangedEvent, Question } from "../api/types";
import { useAuth } from "../auth/AuthContext";

export interface HubEvents {
  questionOffered: IncomingOffer;
  offerWithdrawn: OfferWithdrawnEvent;
  questionUpdated: Question;
  presenceChanged: PresenceChangedEvent;
  /** Bağlantı koptuktan sonra yeniden kuruldu: durumu REST ile toparlayın. */
  reconnected: void;
}
type EventName = keyof HubEvents;
type Listener<K extends EventName> = (payload: HubEvents[K]) => void;

const SERVER_EVENTS: Exclude<EventName, "reconnected">[] =
  ["questionOffered", "offerWithdrawn", "questionUpdated", "presenceChanged"];

export type HubState = "disconnected" | "connecting" | "connected" | "reconnecting";

interface RealtimeValue {
  state: HubState;
  subscribe: <K extends EventName>(event: K, fn: Listener<K>) => () => void;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [state, setState] = useState<HubState>("disconnected");
  const listeners = useRef(new Map<EventName, Set<(p: unknown) => void>>());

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

  const value = useMemo(() => ({ state, subscribe }), [state, subscribe]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtimeState(): HubState {
  const ctx = useContext(RealtimeContext);
  return ctx?.state ?? "disconnected";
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
