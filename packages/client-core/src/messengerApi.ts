import { buildPostMessagePayload, type PostMessageOpts } from "./postMessagePayload.js";

export type MessengerApiConfig = {
  /** Пустая строка = тот же origin (браузер). */
  apiOrigin: string;
  getAccessToken: () => string | null;
  fetchImpl?: typeof fetch;
};

/**
 * Убирает хвост `/api` из базового URL (частая ошибка в VITE_API_ORIGIN),
 * чтобы пути `/api/v1/...` не превращались в `/api/api/v1/...` (404 Not Found на PATCH/DELETE).
 */
function normalizeApiOriginBase(origin: string): string {
  let o = origin.trim().replace(/\/$/, "");
  const ol = o.toLowerCase();
  if (ol.endsWith("/api")) {
    o = o.slice(0, -4);
    o = o.replace(/\/$/, "");
  }
  return o;
}

function joinOrigin(origin: string, path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (!origin.trim()) return p;
  const o = normalizeApiOriginBase(origin);
  return `${o}${p}`;
}

/**
 * Общий HTTP-клиент мессенджера для веба и нативных оболочек.
 * Не хранит сессию — только подставляет Bearer.
 */
export function createMessengerApi(config: MessengerApiConfig) {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);

  const authFetch = (path: string, init?: RequestInit): Promise<Response> => {
    const url = joinOrigin(config.apiOrigin, path);
    const headers = new Headers(init?.headers);
    const t = config.getAccessToken();
    if (t) {
      headers.set("Authorization", `Bearer ${t}`);
    }
    return fetchImpl(url, { ...init, headers });
  };

  return {
    authFetch,

    getMessages(chatId: string, opts?: { ackRead?: boolean }) {
      const q = new URLSearchParams({ chatId });
      if (opts?.ackRead) q.set("ackRead", "1");
      return authFetch(`/api/v1/messages?${q}`, { cache: "no-store" });
    },

    postRead(chatId: string) {
      return authFetch("/api/v1/messages/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId }),
        cache: "no-store",
      });
    },

    postMessage(
      chatId: string,
      text: string,
      opts?: PostMessageOpts,
    ) {
      const body = buildPostMessagePayload(chatId, text, opts);
      return authFetch("/api/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
    },

    patchMessage(messageId: string, text: string) {
      return authFetch(
        `/api/v1/messages/${encodeURIComponent(messageId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
          cache: "no-store",
        }
      );
    },

    deleteMessage(messageId: string) {
      return authFetch(`/api/v1/messages/${encodeURIComponent(messageId)}`, {
        method: "DELETE",
        cache: "no-store",
      });
    },

    /** Удалить весь диалог с peer на сервере (оба участника). */
    purgeDmChat(peerId: string) {
      return authFetch("/api/v1/messages/chat/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId }),
        cache: "no-store",
      });
    },

    getPeers() {
      return authFetch("/api/v1/messages/peers", { cache: "no-store" });
    },

    getUserProfile(peerId: string) {
      return authFetch(
        `/api/v1/user/profile?id=${encodeURIComponent(peerId)}`,
        { cache: "no-store" }
      );
    },

    getFriendStatus(peerId: string) {
      return authFetch(
        `/api/v1/friends/status?peerId=${encodeURIComponent(peerId)}`,
        { cache: "no-store" }
      );
    },

    postFriendRequest(peerId: string) {
      return authFetch("/api/v1/friends/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId }),
        cache: "no-store",
      });
    },

    postFriendAccept(peerId: string) {
      return authFetch("/api/v1/friends/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId }),
        cache: "no-store",
      });
    },

    postFriendCancel(peerId: string) {
      return authFetch("/api/v1/friends/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId }),
        cache: "no-store",
      });
    },

    patchMeBio(bio: string) {
      return authFetch("/api/v1/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bio }),
        cache: "no-store",
      });
    },

    /** Регистрация FCM/APNs/Web Push токена (сервер хранит для будущей рассылки). */
    registerDeviceToken(body: { token: string; platform: string }) {
      return authFetch("/api/v1/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },

    unregisterDeviceToken(token: string) {
      return authFetch("/api/v1/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
    },

    /**
     * URL WebSocket с токеном. При пустом `apiOrigin` нужен браузер (`window`) или задайте origin явно.
     */
    buildWebSocketUrl(accessToken: string): string {
      const origin = config.apiOrigin;
      let wsRoot: string;
      if (origin) {
        const base = normalizeApiOriginBase(origin);
        wsRoot = base.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
      } else if (typeof globalThis !== "undefined" && "location" in globalThis) {
        const loc = globalThis.location as Location;
        wsRoot = `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}`;
      } else {
        wsRoot = "";
      }
      return `${wsRoot}/api/v1/ws?token=${encodeURIComponent(accessToken)}`;
    },
  };
}
