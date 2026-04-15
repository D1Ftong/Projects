import type {
  ChatId,
  LocalMessage,
  PersistedMessengerStateV1,
  UserChatEntry,
} from './types';
import { getPersistence } from './persistence';

/** Смена ключа инвалидирует устаревший кэш (чужие peer / старые тесты). */
const KEY = 'nodum.messenger.v2';

const LEGACY_MESSENGER_KEYS = ['nodum.messenger.v1'] as const;

/** Удалить старые ключи кэша чатов (один раз при загрузке). */
export function purgeLegacyMessengerStorage(): void {
  const p = getPersistence();
  for (const k of LEGACY_MESSENGER_KEYS) {
    try {
      p.removeItem(k);
    } catch {
      /* ignore */
    }
  }
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isLocalMessage(x: unknown): x is LocalMessage {
  if (!isRecord(x)) return false;
  if (
    typeof x.id !== 'string' ||
    typeof x.text !== 'string' ||
    typeof x.createdAt !== 'number'
  ) {
    return false;
  }
  if (x.senderId !== undefined && typeof x.senderId !== 'string') return false;
  return true;
}

function isPublicUser(x: unknown): x is UserChatEntry['user'] {
  if (!isRecord(x)) return false;
  return (
    typeof x.id === 'string' &&
    typeof x.firstName === 'string' &&
    typeof x.username === 'string'
  );
}

function isUserChatEntry(x: unknown): x is UserChatEntry {
  if (!isRecord(x)) return false;
  if (!isPublicUser(x.user)) return false;
  if (!Array.isArray(x.messages)) return false;
  return x.messages.every(isLocalMessage);
}

export function loadMessengerState(): PersistedMessengerStateV1 | null {
  purgeLegacyMessengerStorage();
  try {
    const raw = getPersistence().getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || parsed.v !== 1) return null;
    if (!Array.isArray(parsed.assistantMessages)) return null;
    if (!parsed.assistantMessages.every(isLocalMessage)) return null;
    if (!isRecord(parsed.userChats)) return null;
    const userChats: Record<string, UserChatEntry> = {};
    for (const [id, entry] of Object.entries(parsed.userChats)) {
      if (typeof id !== 'string' || !isUserChatEntry(entry)) continue;
      userChats[id] = entry;
    }
    if (!Array.isArray(parsed.peerOrder)) return null;
    const peerOrder = parsed.peerOrder.filter((x): x is string => typeof x === 'string');
    const activeChatId = parsed.activeChatId;
    const ac: ChatId =
      activeChatId === 'assistant' || typeof activeChatId === 'string'
        ? activeChatId
        : 'assistant';

    const ownerRaw = parsed.ownerUserId;
    const ownerUserId =
      ownerRaw === undefined
        ? undefined
        : typeof ownerRaw === 'string'
          ? ownerRaw
          : null;
    if (ownerRaw !== undefined && ownerUserId === null) return null;

    const peerLastOpenedAt =
      isRecord(parsed.peerLastOpenedAt) &&
      Object.values(parsed.peerLastOpenedAt).every(
        (x) => typeof x === 'number'
      )
        ? (parsed.peerLastOpenedAt as Record<string, number>)
        : undefined;

    let composerDraftsByChat: Record<string, string> | undefined;
    if (isRecord(parsed.composerDraftsByChat)) {
      const d: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.composerDraftsByChat)) {
        if (typeof k !== 'string' || k.length > 200) continue;
        if (typeof v !== 'string' || v.length > 120_000) continue;
        d[k] = v;
      }
      composerDraftsByChat = Object.keys(d).length > 0 ? d : undefined;
    }

    const out: PersistedMessengerStateV1 = {
      v: 1,
      assistantMessages: parsed.assistantMessages,
      userChats,
      peerOrder,
      activeChatId: ac,
      peerLastOpenedAt,
    };
    if (typeof ownerUserId === 'string') out.ownerUserId = ownerUserId;
    if (composerDraftsByChat) out.composerDraftsByChat = composerDraftsByChat;
    return out;
  } catch {
    return null;
  }
}

function withoutSendingFlag(m: LocalMessage): LocalMessage {
  if (!m.sending) return m;
  const { sending: _s, ...rest } = m;
  return rest;
}

export function saveMessengerState(state: Omit<PersistedMessengerStateV1, 'v'>): void {
  try {
    const assistantMessages = state.assistantMessages.map(withoutSendingFlag);
    const userChats: Record<string, UserChatEntry> = {};
    for (const [id, entry] of Object.entries(state.userChats)) {
      userChats[id] = {
        ...entry,
        messages: entry.messages.map(withoutSendingFlag),
      };
    }
    const payload: PersistedMessengerStateV1 = {
      v: 1,
      ...state,
      assistantMessages,
      userChats,
    };
    getPersistence().setItem(KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('[Nodum] Не удалось сохранить чаты', e);
  }
}

/**
 * Загрузка кэша для текущего пользователя.
 * Если в файле уже есть `ownerUserId` и он не совпадает — кэш чужой, не грузим.
 * Старые данные без `ownerUserId` подставляем (миграция); при следующем save появится owner.
 */
export function loadMessengerStateForUser(userId: string | null): PersistedMessengerStateV1 | null {
  if (!userId) return null;
  const loaded = loadMessengerState();
  if (!loaded) return null;
  if (loaded.ownerUserId != null && loaded.ownerUserId !== userId) return null;
  return loaded;
}

export function clearMessengerState(): void {
  try {
    getPersistence().removeItem(KEY);
  } catch {
    /* ignore */
  }
}
