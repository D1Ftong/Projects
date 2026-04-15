import {
  createMessengerApi,
  dmChatId,
  mapServerMessage,
  type LocalMessage,
  type WsChatEvent,
} from "@messenger/client-core";
import { API_ORIGIN } from "../config/env";
import type { FriendRequest, Peer, Session } from "../types/domain";
import { parseJson } from "../utils/http";

type JsonRecord = Record<string, unknown>;

function toPeer(x: JsonRecord): Peer {
  return {
    id: String(x.id ?? x.peerId ?? ""),
    firstName: String(x.firstName ?? ""),
    lastName: typeof x.lastName === "string" ? x.lastName : undefined,
    username: String(x.username ?? ""),
    avatar: typeof x.avatar === "string" ? x.avatar : undefined,
    isFriend: Boolean(x.isFriend ?? x.friend ?? false),
  };
}

export function createMobileApi(getSession: () => Session | null) {
  const api = createMessengerApi({
    apiOrigin: API_ORIGIN,
    getAccessToken: () => getSession()?.accessToken ?? null,
  });

  return {
    async authByEmail(email: string): Promise<{
      token?: string;
      user?: Session["user"];
      codeSent: boolean;
    }> {
      const r = await fetch(`${API_ORIGIN}/api/v1/auth/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await parseJson<JsonRecord>(r)) ?? {};
      if (!r.ok) throw new Error(String(data.error ?? `Ошибка (${r.status})`));
      return {
        token: typeof data.accessToken === "string" ? data.accessToken : undefined,
        user: (data.user ?? undefined) as Session["user"] | undefined,
        codeSent: data.codeSent === true,
      };
    },

    async verifyEmailCode(email: string, code: string): Promise<Session> {
      const r = await fetch(`${API_ORIGIN}/api/v1/auth/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
        }),
      });
      const data = (await parseJson<JsonRecord>(r)) ?? {};
      if (!r.ok) throw new Error(String(data.error ?? `Ошибка (${r.status})`));
      const token =
        typeof data.accessToken === "string" ? data.accessToken : undefined;
      const user = (data.user ?? null) as Session["user"] | null;
      if (!token || !user?.id) {
        throw new Error("Вход не завершён: отсутствует токен или профиль.");
      }
      return { accessToken: token, user };
    },

    async getPeers(): Promise<Peer[]> {
      const r = await api.getPeers();
      const data = await parseJson<unknown>(r);
      if (!r.ok || !Array.isArray(data)) {
        throw new Error("Не удалось загрузить список чатов");
      }
      return data
        .map((x) => toPeer(x as JsonRecord))
        .filter((x) => x.id.length > 0);
    },

    async getMessages(selfUserId: string, peerId: string): Promise<LocalMessage[]> {
      const chatId = dmChatId(selfUserId, peerId);
      const r = await api.getMessages(chatId, { ackRead: true });
      const data = await parseJson<unknown>(r);
      if (!r.ok || !Array.isArray(data)) {
        throw new Error("Не удалось загрузить сообщения");
      }
      return data
        .map((x) => mapServerMessage(x as never))
        .sort((a, b) => a.createdAt - b.createdAt);
    },

    async sendMessage(
      selfUserId: string,
      peerId: string,
      text: string,
      imageDataUrl?: string,
    ): Promise<void> {
      const chatId = dmChatId(selfUserId, peerId);
      const r = await api.postMessage(chatId, text, { image: imageDataUrl });
      if (!r.ok) throw new Error("Сообщение не отправлено");
    },

    async getFriendRequests(): Promise<FriendRequest[]> {
      const r = await api.authFetch("/api/v1/friends/requests", {
        cache: "no-store",
      });
      const data = await parseJson<unknown>(r);
      if (!r.ok || !Array.isArray(data)) {
        throw new Error("Не удалось загрузить заявки");
      }
      return data
        .map((x) => x as JsonRecord)
        .map((x) => {
          const user = toPeer((x.user as JsonRecord) ?? x);
          const incoming = x.direction === "incoming" || x.incoming === true;
          return {
            peerId: user.id,
            direction: incoming ? "incoming" : "outgoing",
            user,
          } satisfies FriendRequest;
        })
        .filter((x) => x.peerId.length > 0);
    },

    async sendFriendRequest(peerId: string): Promise<void> {
      const r = await api.postFriendRequest(peerId);
      if (!r.ok) throw new Error("Не удалось отправить заявку");
    },

    async acceptFriendRequest(peerId: string): Promise<void> {
      const r = await api.postFriendAccept(peerId);
      if (!r.ok) throw new Error("Не удалось принять заявку");
    },

    async cancelFriendRequest(peerId: string): Promise<void> {
      const r = await api.postFriendCancel(peerId);
      if (!r.ok) throw new Error("Не удалось отменить заявку");
    },

    createWs(): WebSocket | null {
      const s = getSession();
      if (!s?.accessToken) return null;
      const wsUrl = api.buildWebSocketUrl(s.accessToken);
      if (!wsUrl) return null;
      return new WebSocket(wsUrl);
    },

    parseWsEvent(raw: string): WsChatEvent | null {
      try {
        return JSON.parse(raw) as WsChatEvent;
      } catch {
        return null;
      }
    },

    async registerDeviceToken(token: string, platform: string): Promise<void> {
      const r = await api.registerDeviceToken({ token, platform });
      if (!r.ok) throw new Error("Не удалось зарегистрировать push-токен");
    },
  };
}
