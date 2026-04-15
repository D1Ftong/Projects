import { useEffect } from "react";
import type { WsChatEvent } from "@messenger/client-core";

type RealtimeOpts = {
  enabled: boolean;
  createSocket: () => WebSocket | null;
  parseEvent: (raw: string) => WsChatEvent | null;
  onEvent: (event: WsChatEvent) => void;
  onError?: (message: string) => void;
};

export function useRealtime(opts: RealtimeOpts): void {
  useEffect(() => {
    if (!opts.enabled) return;
    const ws = opts.createSocket();
    if (!ws) return;
    ws.onmessage = (evt) => {
      const text = typeof evt.data === "string" ? evt.data : "";
      const parsed = opts.parseEvent(text);
      if (parsed) opts.onEvent(parsed);
    };
    ws.onerror = () => opts.onError?.("Проблема с realtime-соединением");
    return () => {
      ws.close();
    };
  }, [opts]);
}
