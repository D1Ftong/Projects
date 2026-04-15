/** Локальное сообщение в UI (время в ms). */
export type LocalMessage = {
  id: string;
  text: string;
  senderId?: string;
  createdAt: number;
  deliveredTo: string[];
  readBy: string[];
  silent?: boolean;
  scheduledFor?: string;
  dispatchedAt?: string;
  deleteAt?: string;
  ephemeralSeconds?: number;
  /** Ответ на сообщение в том же чате (id). */
  replyToId?: string;
  /** Время последнего редактирования (ms). */
  editedAt?: number;
  /** data URL изображения в сообщении. */
  image?: string;
};

export type ChatId = "assistant" | string;

export type PublicUser = {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
};

export type UserChatEntry = {
  user: PublicUser;
  messages: LocalMessage[];
};

/** Событие с WebSocket `/api/v1/ws`. */
export type WsChatEvent =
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
  | { type: "friends.updated" }
  | { type: "chat.cleared"; chatId: string }
  | { type: "message.deleted"; chatId: string; messageId: string }
  | { type: "assistant.verification_code"; email: string; code: string; expiresAt: string }
  | { type: "ping" };
