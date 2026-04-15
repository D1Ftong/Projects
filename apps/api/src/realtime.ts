import type { WebSocket } from "ws";
import { idsMatch } from "./ids.js";

/** userId → открытые WS (для push событий в ЛС). При горизонтальном масштабе заменить на Redis pub/sub. */
const socketsByUser = new Map<string, Set<WebSocket>>();

export function registerUserSocket(userId: string, socket: WebSocket): () => void {
  let set = socketsByUser.get(userId);
  if (!set) {
    set = new Set();
    socketsByUser.set(userId, set);
  }
  set.add(socket);
  return () => {
    set!.delete(socket);
    if (set!.size === 0) socketsByUser.delete(userId);
  };
}

export type ChatEvent =
  | {
      type: "message.created";
      chatId: string;
      message: {
        id: string;
        chatId: string;
        senderId: string;
        text: string;
        createdAt: string;
        deliveredTo: string[];
        readBy: string[];
        replyToId?: string;
        editedAt?: string;
        image?: string;
      };
    }
  | {
      type: "message.updated";
      chatId: string;
      message: {
        id: string;
        chatId: string;
        senderId: string;
        text: string;
        createdAt: string;
        deliveredTo: string[];
        readBy: string[];
        replyToId?: string;
        editedAt?: string;
        image?: string;
      };
    }
  /** Клиенту: перезапросить GET /api/v1/friends (бейдж входящих заявок и список друзей). */
  | { type: "friends.updated" }
  /** ЛС полностью очищен на сервере (удаление у всех). */
  | { type: "chat.cleared"; chatId: string }
  | { type: "message.deleted"; chatId: string; messageId: string }
  | { type: "assistant.verification_code"; email: string; code: string; expiresAt: string }
  | { type: "ping" };

export function broadcastToUsers(userIds: string[], payload: ChatEvent): void {
  const line = JSON.stringify(payload);
  const targets = [...new Set(userIds)];
  for (const uid of targets) {
    for (const [key, set] of socketsByUser) {
      if (!idsMatch(key, uid)) continue;
      for (const ws of set) {
        if (ws.readyState === 1 /* OPEN */) {
          try {
            ws.send(line);
          } catch {
            /* ignore */
          }
        }
      }
    }
  }
}
