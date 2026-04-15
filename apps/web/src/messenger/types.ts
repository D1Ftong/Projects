import type { PublicUser } from '../components/UserSearch';

/** Сообщение в кэше; senderId — с сервера, для своих и чужих */
export type LocalMessage = {
  id: string;
  text: string;
  createdAt: number;
  senderId?: string;
  /** id собеседника в ЛС (сервер при отправке + GET с readerId) */
  deliveredTo?: string[];
  /** id пользователей, кто прочитал (POST /messages/read) */
  readBy?: string[];
  /** Исходящее ещё уходит на сервер (лоадер в пузыре; в storage не сохраняем). */
  sending?: boolean;
  /** Отправлено без звука/пуша. */
  silent?: boolean;
  /** ISO планового времени для отложенного сообщения. */
  scheduledFor?: string;
  /** ISO фактической публикации сообщения. */
  dispatchedAt?: string;
  /** Одноразовое: удаление в указанное время. */
  deleteAt?: string;
  /** Одноразовое: TTL после прочтения, сек. */
  ephemeralSeconds?: number;
  /** Ответ на сообщение (id в том же чате). */
  replyToId?: string;
  /** Время последнего редактирования (ms). */
  editedAt?: number;
  /** data URL изображения. */
  image?: string;
};

export type ChatId = 'assistant' | string;

export type UserChatEntry = {
  user: PublicUser;
  messages: LocalMessage[];
};

export type PersistedMessengerStateV1 = {
  v: 1;
  /** С каким аккаунтом совпадает кэш (защита от чужого кэша после смены пользователя). */
  ownerUserId?: string;
  assistantMessages: LocalMessage[];
  userChats: Record<string, UserChatEntry>;
  peerOrder: string[];
  activeChatId: ChatId;
  /** Время последнего открытия чата с peer (для непрочитанных в списке). */
  peerLastOpenedAt?: Record<string, number>;
  /** Черновик строки ввода отдельно для каждого чата (`assistant` | peerId). */
  composerDraftsByChat?: Record<string, string>;
};
