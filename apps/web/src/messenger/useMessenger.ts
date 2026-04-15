import type { MutableRefObject } from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createMessengerApi,
  dmChatId,
  mapServerMessage,
  otherPeerInDm,
  parseReceiptArraysFromPostPayload,
  resolveOutgoingImageDataUrl,
  type ApiChatMessage,
} from '@messenger/client-core';
import type { User } from '../types';
import type { PublicUser } from '../components/UserSearch';
import { getApiOrigin } from '../api/config';
import { getAccessToken } from '../session';
import {
  loadMessengerStateForUser,
  saveMessengerState,
} from './storage';
import type {
  ChatId,
  LocalMessage,
  PersistedMessengerStateV1,
  UserChatEntry,
} from './types';
import { mergeMessagesWithReceipts } from './receipt';
import {
  resolveCanonicalMessageId,
  sameMessageId,
  sameUserId,
} from './userIds';
import {
  API_RETRY_DELAY_MS,
  delay,
  extractPostMessageErrorText,
  friendlyPostMessageError,
  humanizeMessageActionError,
  shouldRetryHttpStatus,
} from './apiMessageActions';
import { layoutNarrowMediaQuery } from '../layoutBreakpoint';
import type { NotificationPrefs } from '../notificationPrefs';
import type { NotificationSoundId } from '../notificationPrefs';
import { notificationVolumeToGain } from '../notificationPrefs';
import { playNotificationSound } from '../utils/notificationSound';

/** Фоновая синхронизация при отсутствии realtime (сек). */
const POLL_BACKGROUND_MS = 3000;
/** Когда WebSocket подключён — polling только как страховка. */
const POLL_BACKGROUND_WS_MS = 45_000;
/** Открытый ЛС: без WS — чаще подтягиваем. */
const POLL_ACTIVE_DM_MS = 1200;
const POLL_ACTIVE_DM_WS_MS = 5000;

function isNarrowLayout(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(layoutNarrowMediaQuery).matches;
}

/** ЛС с собеседником сейчас на экране (не список чатов на телефоне). */
function isPeerDialogVisible(
  layoutView: 'sidebar' | 'dialog'
): boolean {
  return !isNarrowLayout() || layoutView === 'dialog';
}

function normalizeLoaded(
  loaded: PersistedMessengerStateV1 | null,
): {
  assistantMessages: LocalMessage[];
  userChats: Record<string, UserChatEntry>;
  peerOrder: string[];
  activeChatId: ChatId;
  peerLastOpenedAt: Record<string, number>;
  composerDraftsByChat: Record<string, string>;
} {
  if (!loaded) {
    return {
      assistantMessages: [],
      userChats: {},
      peerOrder: [],
      activeChatId: 'assistant',
      peerLastOpenedAt: {},
      composerDraftsByChat: {},
    };
  }

  let { assistantMessages, userChats, peerOrder, activeChatId } = loaded;

  peerOrder = peerOrder.filter((id: string) => userChats[id] != null);
  for (const id of Object.keys(userChats)) {
    if (!peerOrder.includes(id)) peerOrder.push(id);
  }

  if (activeChatId !== 'assistant' && !userChats[activeChatId]) {
    activeChatId = 'assistant';
  }

  const peerLastOpenedAt = loaded.peerLastOpenedAt ?? {};
  const composerDraftsByChat = loaded.composerDraftsByChat ?? {};

  return {
    assistantMessages,
    userChats,
    peerOrder,
    activeChatId,
    peerLastOpenedAt,
    composerDraftsByChat,
  };
}

export type UseMessengerOptions = {
  /** Вызывается при событии WebSocket `friends.updated` (входящая заявка и т.д.). */
  onFriendsUpdated?: () => void;
  /** Диалог с peer снят с сервера (`chat.cleared`) — сбросить rail (папки, избранное и т.д.). */
  onRemoteChatPurged?: (peerId: string) => void;
  /** Если WebSocket отключён — после успешного GET /messages/peers подтянуть /friends (бейдж заявок). */
  onPeersSynced?: () => void;
  notificationPrefs?: NotificationPrefs;
  /**
   * Data URL вложения (то же значение, что в превью). Читается в sendMessage, если в опциях
   * вызова не передан imageDataUrl — страховка от гонки React state с кликом «Отправить».
   */
  pendingImageDataUrlRef?: MutableRefObject<string | null>;
};

export function useMessenger(
  currentUser: User | null,
  opts?: UseMessengerOptions,
) {
  const onFriendsUpdatedRef = useRef(opts?.onFriendsUpdated);
  onFriendsUpdatedRef.current = opts?.onFriendsUpdated;
  const onRemoteChatPurgedRef = useRef(opts?.onRemoteChatPurged);
  onRemoteChatPurgedRef.current = opts?.onRemoteChatPurged;
  const onPeersSyncedRef = useRef(opts?.onPeersSynced);
  onPeersSyncedRef.current = opts?.onPeersSynced;
  const notificationPrefsRef = useRef<NotificationPrefs | undefined>(opts?.notificationPrefs);
  notificationPrefsRef.current = opts?.notificationPrefs;
  const pendingImageDataUrlRef = opts?.pendingImageDataUrlRef;

  /** После гидратации из localStorage для текущего user id (см. эффект ниже). */
  const hydratedUserIdRef = useRef<string | null>(null);

  const messengerApi = useMemo(
    () =>
      createMessengerApi({
        apiOrigin: getApiOrigin(),
        getAccessToken,
      }),
    []
  );

  const [wsConnected, setWsConnected] = useState(false);
  const wsConnectedRef = useRef(false);
  wsConnectedRef.current = wsConnected;

  const [assistantMessages, setAssistantMessages] = useState<LocalMessage[]>(() => []);
  const [userChats, setUserChats] = useState<Record<string, UserChatEntry>>(() => ({}));
  const [peerOrder, setPeerOrder] = useState<string[]>(() => []);
  const [activeChatId, setActiveChatId] = useState<ChatId>(() => 'assistant');
  const [peerLastOpenedAt, setPeerLastOpenedAt] = useState<Record<string, number>>(() => ({}));
  const [layoutView, setLayoutView] = useState<'sidebar' | 'dialog'>('sidebar');
  const [composerDraftsByChat, setComposerDraftsByChat] = useState<
    Record<string, string>
  >({});
  const composerDraft = useMemo(
    () => composerDraftsByChat[activeChatId] ?? '',
    [activeChatId, composerDraftsByChat],
  );
  const [composerError, setComposerError] = useState<string | null>(null);
  /** Ошибка загрузки списка чатов с API (важно для PWA: первый запрос иногда падает молча). */
  const [syncError, setSyncError] = useState<string | null>(null);
  const notificationAskedRef = useRef(false);
  const notifiedIncomingRef = useRef<Record<string, string>>({});
  const audioUnlockedRef = useRef(false);

  const composerTextRef = useRef('');
  const activeChatIdRef = useRef<ChatId>('assistant');
  const activePeerRef = useRef<PublicUser | null>(null);
  const peerOrderRef = useRef(peerOrder);
  const userChatsRef = useRef(userChats);
  const sendLockRef = useRef(false);

  peerOrderRef.current = peerOrder;
  userChatsRef.current = userChats;

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  /** Синхронизация ref с черновиком выбранного чата (переключение диалога / гидратация). */
  useEffect(() => {
    composerTextRef.current = composerDraftsByChat[activeChatId] ?? '';
  }, [activeChatId, composerDraftsByChat]);

  const playIncomingSound = useCallback(
    (soundId: NotificationSoundId = 'crystal', gainMultiplier = 1) => {
      if (!audioUnlockedRef.current) return;
      playNotificationSound(soundId, gainMultiplier);
    },
    [],
  );

  const notifyIncomingMessage = useCallback(
    (peerId: string, text: string, msgId: string, silent?: boolean) => {
      const prefs = notificationPrefsRef.current;
      const vol = prefs?.notificationVolume ?? 80;
      const dnd = vol === 0;
      if (silent) {
        notifiedIncomingRef.current[peerId] = msgId;
        return;
      }
      if (!dnd && vol >= 10) {
        playIncomingSound(
          prefs?.soundId ?? 'crystal',
          notificationVolumeToGain(vol),
        );
      }
      if (
        dnd ||
        prefs?.popupEnabled === false ||
        typeof Notification === 'undefined' ||
        Notification.permission !== 'granted'
      ) {
        notifiedIncomingRef.current[peerId] = msgId;
        return;
      }
      const p = userChatsRef.current[peerId]?.user;
      const title = p ? `${p.firstName}${p.lastName ? ` ${p.lastName}` : ''}` : 'Новое сообщение';
      try {
        new Notification(title, {
          body: text || 'Откройте чат',
          icon: p?.avatar,
          silent: false,
        });
      } catch {
        /* ignore */
      }
      notifiedIncomingRef.current[peerId] = msgId;
    },
    [playIncomingSound],
  );

  /** Удалить локальный чат с peer (удалённый аккаунт / 404 профиля). */
  const purgePeerLocal = useCallback((peerId: string) => {
    if (peerId === 'assistant') return;
    setUserChats((prev) => {
      if (!prev[peerId]) return prev;
      const { [peerId]: _removed, ...rest } = prev;
      return rest;
    });
    setPeerOrder((prev) => prev.filter((id) => id !== peerId));
    setPeerLastOpenedAt((prev) => {
      if (prev[peerId] == null) return prev;
      const { [peerId]: _r, ...rest } = prev;
      return rest;
    });
    setActiveChatId((prev) => (prev === peerId ? 'assistant' : prev));
    setComposerDraftsByChat((prev) => {
      if (!(peerId in prev)) return prev;
      const { [peerId]: _r, ...rest } = prev;
      return rest;
    });
  }, []);

  /**
   * Peer есть только локально (нет в /peers), но аккаунт на сервере удалён — убрать из списка и storage.
   */
  const pruneStaleLocalPeers = useCallback(
    async (serverPeerIds: string[]): Promise<Set<string>> => {
      const purged = new Set<string>();
      if (!currentUser) return purged;
      const serverSet = new Set(serverPeerIds);
      const candidates = [
        ...new Set([
          ...Object.keys(userChatsRef.current),
          ...peerOrderRef.current,
        ]),
      ].filter((id) => id !== 'assistant' && !serverSet.has(id));
      if (candidates.length === 0) return purged;
      const dead: string[] = [];
      await Promise.all(
        candidates.map(async (id) => {
          try {
            const pr = await messengerApi.getUserProfile(id);
            if (pr.status === 404) dead.push(id);
          } catch {
            /* сеть: не удаляем чат */
          }
        }),
      );
      for (const id of [...new Set(dead)]) {
        purged.add(id);
        purgePeerLocal(id);
      }
      return purged;
    },
    [currentUser, messengerApi, purgePeerLocal],
  );

  /**
   * Сессия поднимается в App асинхронно: гидратация в useLayoutEffect — до useEffect(save).
   * Без раннего «skip по ref»: в PWA/Strict Mode ref мог совпасть с id до применения state из кэша.
   */
  useLayoutEffect(() => {
    if (!currentUser) {
      hydratedUserIdRef.current = null;
      return;
    }
    hydratedUserIdRef.current = currentUser.id;
    const loaded = loadMessengerStateForUser(currentUser.id);
    const n = normalizeLoaded(loaded);
    setAssistantMessages(n.assistantMessages);
    setUserChats(n.userChats);
    setPeerOrder(n.peerOrder);
    setActiveChatId(n.activeChatId);
    setPeerLastOpenedAt(n.peerLastOpenedAt);
    setComposerDraftsByChat(n.composerDraftsByChat);
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) return;
    notificationAskedRef.current = false;
    notifiedIncomingRef.current = {};
    setAssistantMessages([]);
    setUserChats({});
    setPeerOrder([]);
    setActiveChatId('assistant');
    setPeerLastOpenedAt({});
    setComposerDraftsByChat({});
    setSyncError(null);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    /* Не пишем в storage до гидратации из localStorage (useLayoutEffect выше). */
    if (hydratedUserIdRef.current !== currentUser.id) return;
    saveMessengerState({
      ownerUserId: currentUser.id,
      assistantMessages,
      userChats,
      peerOrder,
      activeChatId,
      peerLastOpenedAt,
      composerDraftsByChat,
    });
  }, [
    currentUser?.id,
    assistantMessages,
    userChats,
    peerOrder,
    activeChatId,
    peerLastOpenedAt,
    composerDraftsByChat,
  ]);

  const syncComposerRef = useCallback((text: string) => {
    composerTextRef.current = text;
    const id = activeChatIdRef.current;
    setComposerDraftsByChat((prev) => ({ ...prev, [String(id)]: text }));
    setComposerError(null);
  }, []);

  const clearComposerError = useCallback(() => {
    setComposerError(null);
  }, []);

  /** Смена чата — сбрасываем ошибку отправки (она относится к предыдущему контексту). */
  useEffect(() => {
    setComposerError(null);
  }, [activeChatId]);

  /**
   * Подтягивает сообщения с сервера. Если локальной записи чата ещё нет — создаёт её,
   * запрашивая профиль собеседника (иначе второй участник диалога никогда не видел историю).
   */
  const fetchPeerMessages = useCallback(
    async (peerId: string, opts?: { markRead?: boolean }) => {
      if (!currentUser || peerId === 'assistant') return;
      const chatId = dmChatId(currentUser.id, peerId);
      const markRead = opts?.markRead ?? false;
      try {
        const res = await messengerApi.getMessages(chatId, { ackRead: markRead });
        if (!res.ok) return;
        let data = (await res.json()) as { items: ApiChatMessage[] };

        if (markRead) {
          const r2 = await messengerApi.postRead(chatId);
          if (r2.ok) {
            data = (await r2.json()) as { items: ApiChatMessage[] };
          }
        }

        const items: LocalMessage[] = (data.items ?? []).map(mapServerMessage).map((m) => {
          if (m.deleteAt) return m;
          if (typeof m.ephemeralSeconds !== 'number' || m.ephemeralSeconds <= 0) return m;
          const readBy = Array.isArray(m.readBy) ? m.readBy : [];
          const sender = String(m.senderId ?? '').trim().toLowerCase();
          const readByOther = readBy.some((id) => String(id).trim().toLowerCase() !== sender);
          if (!readByOther) return m;
          return {
            ...m,
            // Fallback: если сервер не прислал deleteAt, удаляем через TTL от текущей синхронизации.
            deleteAt: new Date(Date.now() + Math.floor(m.ephemeralSeconds) * 1000).toISOString(),
          };
        });

        const pr = await messengerApi.getUserProfile(peerId);
        if (pr.status === 404) {
          purgePeerLocal(peerId);
          return;
        }
        let peerUser: PublicUser | undefined;
        if (pr.ok) {
          peerUser = (await pr.json()) as PublicUser;
        } else {
          peerUser = userChatsRef.current[peerId]?.user;
        }
        if (!peerUser) return;

        setUserChats((prev) => ({
          ...prev,
          [peerId]: {
            user: peerUser!,
            messages: mergeMessagesWithReceipts(prev[peerId]?.messages, items),
          },
        }));
      } catch (e) {
        console.warn('[messenger] fetchPeerMessages', peerId, e);
      }
    },
    [currentUser, messengerApi, purgePeerLocal]
  );

  /** С сервера: все peer id, с кем уже есть сообщения — с повторными попытками (iOS PWA / нестабильная сеть). */
  const syncPeersFromServer = useCallback(async () => {
    if (!currentUser) return;
    const maxAttempts = 3;
    const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const r = await messengerApi.getPeers();
        if (!r.ok) {
          if (attempt < maxAttempts - 1) {
            await delay(350 * (attempt + 1));
            continue;
          }
          setSyncError(
            r.status === 401
              ? 'Сессия недействительна или истекла. Выйдите и войдите снова.'
              : 'Не удалось загрузить чаты. Проверьте сеть и нажмите «Повторить».'
          );
          console.warn('[messenger] getPeers failed', r.status);
          return;
        }

        setSyncError(null);
        const data = (await r.json()) as { peerIds?: string[] };
        const peerIds = data.peerIds ?? [];

        const purgedLocals = await pruneStaleLocalPeers(peerIds);

        /* Сервер — источник истины по списку собеседников; порядок: сначала peer с сервера, затем локальные хвосты без дублей. */
        setPeerOrder((prev) => {
          const seen = new Set<string>();
          const next: string[] = [];
          for (const id of peerIds) {
            if (!seen.has(id)) {
              seen.add(id);
              next.push(id);
            }
          }
          for (const id of prev) {
            if (purgedLocals.has(id)) continue;
            if (!seen.has(id)) {
              seen.add(id);
              next.push(id);
            }
          }
          return next;
        });

        if (!wsConnectedRef.current) {
          onPeersSyncedRef.current?.();
        }

        if (peerIds.length === 0) return;

        await Promise.all(peerIds.map((pid) => fetchPeerMessages(pid)));
        return;
      } catch (e) {
        if (attempt < maxAttempts - 1) {
          await delay(350 * (attempt + 1));
          continue;
        }
        setSyncError(
          'Не удалось загрузить чаты. Проверьте сеть и нажмите «Повторить» или обновите страницу.'
        );
        console.warn('[messenger] syncPeersFromServer', e);
      }
    }
  }, [currentUser, fetchPeerMessages, messengerApi, pruneStaleLocalPeers]);

  const retrySyncPeers = useCallback((): Promise<void> => {
    setSyncError(null);
    return syncPeersFromServer();
  }, [syncPeersFromServer]);

  const activePeer = useMemo(
    () => (activeChatId !== 'assistant' ? userChats[activeChatId]?.user ?? null : null),
    [activeChatId, userChats]
  );

  useEffect(() => {
    activePeerRef.current = activePeer;
  }, [activePeer]);

  useEffect(() => {
    userChatsRef.current = userChats;
  }, [userChats]);

  /** Вход: подтянуть все диалоги + фоновый опрос (реже, если WS уже подключён). */
  useEffect(() => {
    if (!currentUser) return;
    void syncPeersFromServer();
    const intervalMs = wsConnected ? POLL_BACKGROUND_WS_MS : POLL_BACKGROUND_MS;
    const t = setInterval(() => {
      void syncPeersFromServer();
    }, intervalMs);
    return () => clearInterval(t);
  }, [currentUser?.id, syncPeersFromServer, wsConnected]);

  /** Realtime: догоняем ЛС при событии с сервера (основной канал вместо частого polling). */
  useEffect(() => {
    if (!currentUser) return;
    if (notificationAskedRef.current) return;
    notificationAskedRef.current = true;
    const unlock = () => {
      audioUnlockedRef.current = true;
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => {});
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      unlock();
    }
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser) return;
    const token = getAccessToken();
    if (!token) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(messengerApi.buildWebSocketUrl(token));
    } catch {
      return;
    }
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data)) as {
          type?: string;
          chatId?: string;
          messageId?: string;
          email?: string;
          code?: string;
          expiresAt?: string;
          message?: {
            id?: string;
            text?: string;
            senderId?: string;
            silent?: boolean;
            image?: string;
          };
        };
        if (data.type === 'message.created' && data.chatId) {
          const peer = otherPeerInDm(data.chatId, currentUser.id);
          if (peer) {
            const activeSame = activeChatIdRef.current === peer && isPeerDialogVisible(layoutView);
            const msgId = typeof data.message?.id === 'string' ? data.message.id : crypto.randomUUID();
            if (!activeSame) {
              const raw = data.message;
              const bodyText =
                typeof raw?.text === 'string' && raw.text.trim()
                  ? raw.text
                  : raw?.image
                    ? 'Фото'
                    : '';
              notifyIncomingMessage(peer, bodyText, msgId, raw?.silent);
            }
            void fetchPeerMessages(peer, { markRead: false });
          }
        } else if (data.type === 'message.updated' && data.chatId && data.message) {
          const peer = otherPeerInDm(data.chatId, currentUser.id);
          if (!peer) return;
          const raw = data.message as ApiChatMessage;
          if (typeof raw.id !== 'string') return;
          const mapped = mapServerMessage(raw);
          setUserChats((prev) => {
            const cur = prev[peer];
            if (!cur) return prev;
            if (!cur.messages.some((m) => sameMessageId(m.id, mapped.id)))
              return prev;
            return {
              ...prev,
              [peer]: {
                ...cur,
                messages: cur.messages.map((m) =>
                  sameMessageId(m.id, mapped.id)
                    ? { ...m, ...mapped }
                    : m,
                ),
              },
            };
          });
        } else if (data.type === 'friends.updated') {
          onFriendsUpdatedRef.current?.();
        } else if (data.type === 'message.deleted' && data.chatId && data.messageId) {
          const peer = otherPeerInDm(data.chatId, currentUser.id);
          if (!peer) return;
          setUserChats((prev) => {
            const cur = prev[peer];
            if (!cur) return prev;
            const next = cur.messages.filter(
              (m) => !sameMessageId(m.id, data.messageId),
            );
            return { ...prev, [peer]: { ...cur, messages: next } };
          });
        } else if (data.type === 'assistant.verification_code' && data.code) {
          setAssistantMessages((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              text: `Код подтверждения для ${data.email ?? "вашего адреса"}: ${data.code}`,
              createdAt: Date.now(),
            },
          ]);
        } else if (data.type === 'chat.cleared' && data.chatId) {
          const peer = otherPeerInDm(data.chatId, currentUser.id);
          if (peer) {
            purgePeerLocal(peer);
            onRemoteChatPurgedRef.current?.(peer);
          }
        }
      } catch {
        /* ignore */
      }
    };
    return () => {
      setWsConnected(false);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }, [currentUser?.id, fetchPeerMessages, layoutView, messengerApi, notifyIncomingMessage, purgePeerLocal]);

  useEffect(() => {
    if (!currentUser) return;
    for (const [peerId, entry] of Object.entries(userChats)) {
      const latestIncoming = [...entry.messages]
        .reverse()
        .find((m) => m.senderId && !sameUserId(m.senderId, currentUser.id));
      if (!latestIncoming) continue;
      if (notifiedIncomingRef.current[peerId] === latestIncoming.id) continue;
      const activeSame = activeChatIdRef.current === peerId && isPeerDialogVisible(layoutView);
      if (activeSame) {
        notifiedIncomingRef.current[peerId] = latestIncoming.id;
        continue;
      }
      notifyIncomingMessage(
        peerId,
        latestIncoming.text?.trim()
          ? latestIncoming.text
          : latestIncoming.image
            ? 'Фото'
            : '',
        latestIncoming.id,
        latestIncoming.silent,
      );
    }
  }, [currentUser?.id, userChats, layoutView, notifyIncomingMessage]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setUserChats((prev) => {
        let changed = false;
        const next: Record<string, UserChatEntry> = {};
        for (const [peerId, entry] of Object.entries(prev)) {
          const messages = entry.messages.filter((m) => {
            if (!m.deleteAt) return true;
            const ts = Date.parse(m.deleteAt);
            if (!Number.isFinite(ts)) return true;
            return ts > now;
          });
          if (messages.length !== entry.messages.length) changed = true;
          next[peerId] = messages.length === entry.messages.length ? entry : { ...entry, messages };
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  /** Сразу после возврата на вкладку / сети — догоняем историю (моб. браузеры режут таймеры в фоне). */
  useEffect(() => {
    if (!currentUser) return;
    const run = () => {
      void syncPeersFromServer();
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    window.addEventListener('pageshow', run);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', run);
      window.removeEventListener('focus', run);
      window.removeEventListener('pageshow', run);
    };
  }, [currentUser?.id, syncPeersFromServer]);

  /** Открытый диалог с пользователем — быстрее, чем общий интервал. */
  useEffect(() => {
    if (!currentUser || activeChatId === 'assistant') return;

    const tick = () => {
      const markRead = isPeerDialogVisible(layoutView);
      void fetchPeerMessages(activeChatId, { markRead });
    };

    void tick();
    const id = window.setInterval(tick, wsConnected ? POLL_ACTIVE_DM_WS_MS : POLL_ACTIVE_DM_MS);
    const onFocus = () => {
      void tick();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.id, activeChatId, layoutView, fetchPeerMessages, wsConnected]);

  /**
   * Триггер «чат открыт и виден» → GET с ackRead + POST /messages/read (дублирование на случай прокси).
   * На телефоне в списке чатов (layoutView=sidebar) не помечаем, даже если activeChatId выбран.
   */
  useEffect(() => {
    if (!currentUser || activeChatId === 'assistant') return;
    if (!isPeerDialogVisible(layoutView)) return;
    void fetchPeerMessages(activeChatId, { markRead: true });
  }, [currentUser?.id, activeChatId, layoutView, fetchPeerMessages]);

  const openPeerChat = useCallback(
    (user: PublicUser) => {
      setUserChats((prev) => ({
        ...prev,
        [user.id]: prev[user.id] ?? { user, messages: [] },
      }));
      setPeerOrder((ids) => (ids.includes(user.id) ? ids : [...ids, user.id]));
      setActiveChatId(user.id);
      setPeerLastOpenedAt((prev) => ({ ...prev, [user.id]: Date.now() }));
      if (isNarrowLayout()) setLayoutView('dialog');
      /* Подтяжка истории и markRead — в эффекте после выбора activeChatId + layoutView */
    },
    []
  );

  const selectAssistantChat = useCallback(() => {
    setActiveChatId('assistant');
    if (isNarrowLayout()) setLayoutView('dialog');
  }, []);

  const selectPeerChat = useCallback((peerId: string) => {
    setActiveChatId(peerId);
    setPeerLastOpenedAt((prev) => ({ ...prev, [peerId]: Date.now() }));
    if (isNarrowLayout()) setLayoutView('dialog');
  }, []);

  const goBackToSidebar = useCallback(() => {
    setLayoutView('sidebar');
    const ae = document.activeElement;
    if (ae instanceof HTMLElement) ae.blur();
    window.getSelection()?.removeAllRanges();
  }, []);

  const activeMessages = useMemo(() => {
    if (activeChatId === 'assistant') return assistantMessages;
    return userChats[activeChatId]?.messages ?? [];
  }, [activeChatId, assistantMessages, userChats]);

  /** Пока на экране виден диалог с peer — метка «просмотрено» для бейджа непрочитанных. */
  useEffect(() => {
    if (!currentUser || activeChatId === 'assistant') return;
    if (!isPeerDialogVisible(layoutView)) return;
    const t = Date.now();
    setPeerLastOpenedAt((prev) => ({ ...prev, [activeChatId]: t }));
  }, [currentUser?.id, activeChatId, layoutView, activeMessages]);

  const editMessage = useCallback(
    async (messageId: string, text: string): Promise<boolean> => {
      if (!currentUser) return false;
      const chatId = activeChatIdRef.current;
      if (chatId === 'assistant') return false;
      const trimmed = text.trim();
      if (!trimmed) return false;

      const canonicalId = resolveCanonicalMessageId(
        userChatsRef.current[chatId]?.messages,
        messageId,
      );
      if (!String(canonicalId).trim()) {
        setComposerError('Не удалось определить сообщение для правки.');
        return false;
      }

      setUserChats((prev) => {
        const cur = prev[chatId];
        if (!cur) return prev;
        return {
          ...prev,
          [chatId]: {
            ...cur,
            messages: cur.messages.map((m) =>
              sameMessageId(m.id, messageId)
                ? { ...m, text: trimmed, sending: true }
                : m,
            ),
          },
        };
      });

      const runPatch = () =>
        messengerApi.patchMessage(canonicalId, trimmed);

      try {
        let res = await runPatch();
        if (!res.ok && shouldRetryHttpStatus(res.status)) {
          await delay(API_RETRY_DELAY_MS);
          res = await runPatch();
        }

        const rawText = await res.text();
        let parsed: unknown = {};
        try {
          parsed = rawText ? JSON.parse(rawText) : {};
        } catch {
          parsed = {};
        }

        if (!res.ok) {
          setComposerError(
            humanizeMessageActionError(
              res.status,
              parsed,
              `Не удалось изменить сообщение (${res.status})`,
            ),
          );
          void fetchPeerMessages(chatId, { markRead: false });
          return false;
        }

        const payload = parsed as ApiChatMessage;
        const mapped = mapServerMessage(payload);
        setUserChats((prev) => {
          const cur = prev[chatId];
          if (!cur) return prev;
          return {
            ...prev,
            [chatId]: {
              ...cur,
              messages: cur.messages.map((m) =>
                sameMessageId(m.id, messageId)
                  ? { ...m, ...mapped, sending: false }
                  : m,
              ),
            },
          };
        });
        setComposerError(null);
        return true;
      } catch {
        setComposerError('Сеть недоступна. Проверьте соединение.');
        void fetchPeerMessages(chatId, { markRead: false });
        return false;
      }
    },
    [currentUser, fetchPeerMessages, messengerApi],
  );

  const deleteMessage = useCallback(
    async (messageId: string): Promise<boolean> => {
      if (!currentUser) return false;
      const chatId = activeChatIdRef.current;
      if (chatId === 'assistant') return false;

      setComposerError(null);

      const cur = userChatsRef.current[chatId];
      const canonicalId = resolveCanonicalMessageId(
        cur?.messages,
        messageId,
      );
      if (!String(canonicalId).trim()) {
        setComposerError('Не удалось определить сообщение для удаления.');
        return false;
      }

      setUserChats((prev) => {
        const c = prev[chatId];
        if (!c) return prev;
        return {
          ...prev,
          [chatId]: {
            ...c,
            messages: c.messages.filter(
              (m) => !sameMessageId(m.id, messageId),
            ),
          },
        };
      });

      const runDelete = () =>
        messengerApi.deleteMessage(canonicalId);

      try {
        let res = await runDelete();
        if (!res.ok && shouldRetryHttpStatus(res.status)) {
          await delay(API_RETRY_DELAY_MS);
          res = await runDelete();
        }

        if (!res.ok) {
          const rawText = await res.text();
          let parsed: unknown = {};
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch {
            parsed = {};
          }
          setComposerError(
            humanizeMessageActionError(
              res.status,
              parsed,
              `Не удалось удалить сообщение (${res.status})`,
            ),
          );
          void fetchPeerMessages(chatId, { markRead: false });
          return false;
        }
        setComposerError(null);
        return true;
      } catch {
        setComposerError('Сеть недоступна. Проверьте соединение.');
        void fetchPeerMessages(chatId, { markRead: false });
        return false;
      }
    },
    [currentUser, fetchPeerMessages, messengerApi],
  );

  const sendMessage = useCallback(async (opts?: {
    silent?: boolean;
    sendAt?: string;
    ephemeralSeconds?: number;
    replyToMessageId?: string;
    editingMessageId?: string;
    /** data URL JPEG после сжатия на клиенте */
    imageDataUrl?: string;
  }): Promise<boolean> => {
    if (sendLockRef.current) return false;
    /** Невидимые символы из contenteditable не должны считаться «текстом» без фото. */
    const text = composerTextRef.current
      .replace(/\u200b/g, '')
      .replace(/\ufeff/g, '')
      .trim();
    const imageDataUrl = resolveOutgoingImageDataUrl(
      opts?.imageDataUrl,
      pendingImageDataUrlRef,
    );

    const chatId = activeChatIdRef.current;

    if (
      opts?.editingMessageId &&
      chatId !== 'assistant' &&
      !imageDataUrl
    ) {
      if (!text) return false;
      sendLockRef.current = true;
      setComposerError(null);
      try {
        const okEdit = await editMessage(opts.editingMessageId, text);
        if (!okEdit) return false;
        composerTextRef.current = '';
        setComposerDraftsByChat((prev) => ({ ...prev, [String(chatId)]: '' }));
        return true;
      } finally {
        sendLockRef.current = false;
      }
    }

    if (!text && !imageDataUrl) return false;

    if (chatId === 'assistant') {
      if (imageDataUrl) {
        setComposerError(
          'Фото можно отправлять только в личных чатах с пользователями',
        );
        return false;
      }
      sendLockRef.current = true;
      try {
        composerTextRef.current = '';
        setComposerDraftsByChat((prev) => ({ ...prev, assistant: '' }));
        setComposerError(null);
        const msg: LocalMessage = {
          id: crypto.randomUUID(),
          text,
          createdAt: Date.now(),
          senderId: currentUser?.id,
        };
        setAssistantMessages((prev) => [...prev, msg]);
        return true;
      } finally {
        sendLockRef.current = false;
      }
    }

    if (!currentUser) {
      setComposerError('Войдите в аккаунт, чтобы отправлять сообщения');
      return false;
    }

    sendLockRef.current = true;
    setComposerError(null);

    let curEntry = userChatsRef.current[chatId];
    if (!curEntry && activePeerRef.current?.id === chatId) {
      curEntry = { user: activePeerRef.current, messages: [] };
    }
    if (!curEntry) {
      setComposerError('Чат недоступен. Откройте диалог с собеседником.');
      sendLockRef.current = false;
      return false;
    }

    const tempId = crypto.randomUUID();
    const optimistic: LocalMessage = {
      id: tempId,
      text,
      createdAt: Date.now(),
      senderId: currentUser.id,
      sending: true,
      silent: opts?.silent === true,
      scheduledFor: opts?.sendAt,
      ephemeralSeconds: opts?.ephemeralSeconds,
      replyToId: opts?.replyToMessageId,
      image: imageDataUrl,
    };

    setUserChats((prev) => {
      let cur = prev[chatId];
      if (!cur && activePeerRef.current?.id === chatId) {
        cur = { user: activePeerRef.current, messages: [] };
      }
      if (!cur) {
        console.warn('[messenger] нет записи чата для', chatId);
        return prev;
      }
      return {
        ...prev,
        [chatId]: { ...cur, messages: [...cur.messages, optimistic] },
      };
    });

    composerTextRef.current = '';
    setComposerDraftsByChat((prev) => ({ ...prev, [String(chatId)]: '' }));

    const removeOptimistic = () => {
      setUserChats((prev) => {
        const cur = prev[chatId];
        if (!cur) return prev;
        return {
          ...prev,
          [chatId]: {
            ...cur,
            messages: cur.messages.filter((m) => m.id !== tempId),
          },
        };
      });
    };

    try {
      const dm = dmChatId(currentUser.id, chatId);
      const imageForPost = resolveOutgoingImageDataUrl(
        opts?.imageDataUrl,
        pendingImageDataUrlRef,
      );
      const res = await messengerApi.postMessage(dm, text, {
        silent: opts?.silent,
        sendAt: opts?.sendAt,
        ephemeralSeconds: opts?.ephemeralSeconds,
        replyToMessageId: opts?.replyToMessageId,
        image: imageForPost,
      });

      let payload: {
        error?: string;
        id?: string;
        createdAt?: string;
        senderId?: string;
        text?: string;
        silent?: boolean;
        scheduledFor?: string;
        scheduled_for?: string;
        dispatchedAt?: string;
        dispatched_at?: string;
        deleteAt?: string;
        delete_at?: string;
        ephemeralSeconds?: number;
        ephemeral_seconds?: number;
        image?: string;
      } = {};
      try {
        payload = await res.json();
      } catch {
        /* empty */
      }

      if (!res.ok) {
        removeOptimistic();
        composerTextRef.current = text;
        setComposerDraftsByChat((prev) => ({ ...prev, [String(chatId)]: text }));
        const rawPostErr = extractPostMessageErrorText(payload);
        const apiErr = rawPostErr
          ? friendlyPostMessageError(rawPostErr) ?? rawPostErr
          : undefined;
        setComposerError(
          apiErr ||
            (res.status === 403
              ? 'Профиль не найден на сервере. Выйдите и войдите снова.'
              : `Не удалось отправить (${res.status})`)
        );
        return false;
      }

      const item = payload as {
        id?: string;
        text?: string;
        createdAt: string;
        senderId: string;
      };

      if (
        typeof item.id !== 'string' ||
        !item.id ||
        typeof item.createdAt !== 'string' ||
        typeof item.senderId !== 'string'
      ) {
        removeOptimistic();
        composerTextRef.current = text;
        setComposerDraftsByChat((prev) => ({ ...prev, [String(chatId)]: text }));
        const rawIncomplete = extractPostMessageErrorText(payload);
        setComposerError(
          (rawIncomplete
            ? friendlyPostMessageError(rawIncomplete) ?? rawIncomplete
            : undefined) ||
            'Ответ сервера без данных сообщения. Попробуйте ещё раз.'
        );
        return false;
      }
      const { deliveredTo: dRaw, readBy: rRaw } = parseReceiptArraysFromPostPayload(payload);
      const mappedPost = mapServerMessage(payload as ApiChatMessage);
      const replyToId =
        mappedPost.replyToId ?? opts?.replyToMessageId ?? undefined;
      const msg: LocalMessage = {
        ...mappedPost,
        replyToId,
        image: mappedPost.image ?? imageDataUrl,
        deliveredTo: dRaw.length ? dRaw : mappedPost.deliveredTo,
        readBy: rRaw.length ? rRaw : mappedPost.readBy,
        silent: payload.silent === true,
      };

      setUserChats((prev) => {
        let cur = prev[chatId];
        if (!cur && activePeerRef.current?.id === chatId) {
          cur = { user: activePeerRef.current, messages: [] };
        }
        if (!cur) {
          console.warn('[messenger] нет записи чата для', chatId);
          queueMicrotask(() => {
            removeOptimistic();
            void fetchPeerMessages(chatId, { markRead: false });
          });
          return prev;
        }
        const idx = cur.messages.findIndex((m) => m.id === tempId);
        const next =
          idx >= 0
            ? cur.messages.map((m) => (m.id === tempId ? msg : m))
            : cur.messages.some((m) => m.id === msg.id)
              ? cur.messages
              : [...cur.messages, msg];
        return {
          ...prev,
          [chatId]: { ...cur, messages: next },
        };
      });

      setPeerOrder((prev) => [chatId, ...prev.filter((id) => id !== chatId)]);

      void fetchPeerMessages(chatId, { markRead: false });
      return true;
    } catch (e) {
      console.error('[messenger] send', e);
      removeOptimistic();
      composerTextRef.current = text;
      setComposerDraftsByChat((prev) => ({ ...prev, [String(chatId)]: text }));
      setComposerError('Сеть недоступна. Проверьте соединение.');
      return false;
    } finally {
      sendLockRef.current = false;
    }
  }, [
    currentUser,
    editMessage,
    fetchPeerMessages,
    messengerApi,
    pendingImageDataUrlRef,
  ]);

  /** Удалить локальный диалог с пользователем (кэш и список; сервер не трогаем). */
  const removePeerChat = useCallback(
    (peerId: string) => {
      purgePeerLocal(peerId);
    },
    [purgePeerLocal],
  );

  /** Удалить весь ЛС с peer на сервере и локально (инициатор). */
  const purgeDmChatOnServer = useCallback(
    async (peerId: string): Promise<{ ok: boolean; status?: number }> => {
      if (!currentUser || peerId === 'assistant') {
        return { ok: false, status: 400 };
      }
      const res = await messengerApi.purgeDmChat(peerId);
      if (!res.ok) {
        return { ok: false, status: res.status };
      }
      purgePeerLocal(peerId);
      return { ok: true };
    },
    [currentUser, messengerApi, purgePeerLocal],
  );

  const clearAssistantMessages = useCallback(() => {
    setAssistantMessages([]);
    setComposerDraftsByChat((prev) => ({ ...prev, assistant: '' }));
  }, []);

  return {
    assistantMessages,
    userChats,
    peerOrder,
    activeChatId,
    activeMessages,
    activePeer,
    peerLastOpenedAt,
    layoutView,
    composerDraft,
    composerError,
    syncError,
    retrySyncPeers,
    syncComposerRef,
    clearComposerError,
    sendMessage,
    editMessage,
    deleteMessage,
    openPeerChat,
    selectAssistantChat,
    selectPeerChat,
    goBackToSidebar,
    removePeerChat,
    purgeDmChatOnServer,
    clearAssistantMessages,
  };
}
