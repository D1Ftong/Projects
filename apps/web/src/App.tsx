import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type TouchEvent,
  type ChangeEvent,
} from "react";
import { createPortal } from "react-dom";
import type { User } from "./types";
import { UserSearch, type PublicUser } from "./components/UserSearch";
import { ProfileLoginButton } from "./components/ProfileLoginButton";
import { FitWordsText } from "./components/FitWordsText";
import { UserProfileModal } from "./components/UserProfileModal";
import { AuthForm } from "./components/AuthForm";
import { EmailVerifyForm } from "./components/EmailVerifyForm";
import { ProfileForm } from "./components/ProfileForm";
import { AppInstallDialog } from "./components/AppInstallDialog.tsx";
import { ThemeBootstrap } from "./theme/ThemeBootstrap";
import { ChatThemeDialog } from "./theme/ChatThemeDialog";
import { getAppTheme } from "../appTheme.js";
import { useMessenger } from "./messenger/useMessenger";
import {
  dmReceiptState,
  getPeerLastOpenedCursor,
  lastActivityAt,
  unreadIncomingCount,
} from "./messenger/receipt";
import { normalizeEmail } from "@messenger/shared";
import { apiFetch } from "./api/client";
import {
  fetchUserByAccessToken,
  isEmailAlreadyRegisteredError,
  requestAuthByEmail,
  requestRegisterByEmail,
  requestVerifyEmail,
} from "./auth/emailAuthApi";
import {
  clearPendingProfileEmail,
  readPendingProfileEmail,
  readPendingRegistrationCodeRequired,
  readPendingRegistrationStep,
  writePendingRegistration,
} from "./auth/pendingProfileEmail";
import {
  clearSession,
  getAccessToken,
  getInitialAuthState,
  loadSession,
  readLegacyUserJson,
  saveSession,
} from "./session";
import { useMessageEntrance } from "./hooks/useMessageEntrance";
import {
  useSidebarResize,
  useWideDesktopLayout,
} from "./hooks/useSidebarResize";
import { useVisualViewportCss } from "./hooks/useVisualViewportCss";
import { useNarrowDialogSwipe } from "./hooks/useNarrowDialogSwipe";
import { useChatListPullRefresh } from "./hooks/useChatListPullRefresh";
import { sameMessageId, sameUserId } from "./messenger/userIds";
import { peerPresenceLabel } from "./messenger/presence";
import { publicUserDisplayName } from "./messenger/displayName";
import { AppRail } from "./components/AppRail";
import { MobileRailDialog } from "./components/MobileRailDialog";
import { ComposerField } from "./components/ComposerField";
import { IncomingFriendRequests } from "./components/IncomingFriendRequests";
import { OutgoingFriendRequests } from "./components/OutgoingFriendRequests";
import {
  ChatContextMenu,
  ChatRowFavoriteStarIcon,
  ChatRowMutedBellIcon,
  ChatRowPinIcon,
} from "./components/ChatContextMenu";
import {
  useRailStorage,
  type RailTab,
} from "./hooks/useRailStorage";
import { sortPeerIdsWithPinned } from "./utils/sortPeersWithPinned";
import {
  buildChatExportText,
  downloadTextFile,
} from "./utils/chatExport";
import {
  defaultNotificationPrefs,
  loadNotificationPrefs,
  saveNotificationPrefs,
  type NotificationPrefs,
} from "./notificationPrefs";
import type { LocalMessage } from "./messenger/types";
import { processChatImageFile } from "./utils/avatarImage";

function railEmptyHint(tab: RailTab, folderCount: number): string {
  switch (tab) {
    case "friends":
      return "Нет чатов с друзьями. Добавьте пользователей в друзья.";
    case "folders":
      if (folderCount === 0) {
        return "Создайте папку кнопкой «+», затем ПКМ или долгое нажатие на чат — «Добавить в папку».";
      }
      return "В этой папке пока нет чатов. Назначьте чат в папку в строке чата.";
    case "starred":
      return "Нет избранных чатов. ПКМ по чату или долгое нажатие — «В избранное».";
    case "archive":
      return "Архив пуст.";
    default:
      return "";
  }
}

/**
 * Ступени сжатия сайдбара (десктоп):
 * 0 — всё видно · 1 — скрыта тема · 2 — скрыто имя · 3 — узкий: лого + лупа + аватар в шапке + в списке только аватары (без «…»).
 * 4 — ещё уже (<132px); тот же визуальный режим, что и 3.
 */
function getSidebarTier(wide: boolean, widthPx: number): 0 | 1 | 2 | 3 | 4 {
  if (!wide) return 0;
  if (widthPx >= 328) return 0;
  if (widthPx >= 268) return 1;
  if (widthPx >= 220) return 2;
  if (widthPx >= 132) return 3;
  return 4;
}

function formatMsgTime(ts: number | string): string {
  const n = typeof ts === "number" ? ts : Date.parse(String(ts));
  if (Number.isNaN(n)) return "—";
  return new Date(n).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function lastPreview(messages: { text: string; image?: string }[]): string {
  if (messages.length === 0) return "Нет сообщений";
  const last = messages[messages.length - 1];
  const t = (last.text ?? "").trim();
  if (last.image && !t) return "📷 Фото";
  if (last.image && t) {
    return t.length > 72 ? `📷 ${t.slice(0, 72)}…` : `📷 ${t}`;
  }
  return t.length > 80 ? `${t.slice(0, 80)}…` : t;
}

/** Цитата «ответа» в пузыре (как в Telegram). */
function replyQuoteFor(
  m: LocalMessage,
  list: LocalMessage[],
  currentUser: User | null,
  peer: PublicUser | null,
): { author: string; snippet: string } | null {
  if (!m.replyToId) return null;
  const orig = list.find((x) => sameMessageId(x.id, m.replyToId));
  if (!orig) {
    return { author: "…", snippet: "Сообщение недоступно" };
  }
  let author = "…";
  if (
    currentUser &&
    orig.senderId &&
    sameUserId(orig.senderId, currentUser.id)
  ) {
    author = "Вы";
  } else if (
    peer &&
    orig.senderId &&
    sameUserId(orig.senderId, peer.id)
  ) {
    author = publicUserDisplayName(peer);
  }
  const raw = (orig.text ?? "").trim();
  const snippet =
    orig.image && !raw
      ? "Фото"
      : raw.length > 100
        ? `${raw.slice(0, 100)}…`
        : raw;
  return { author, snippet };
}

function userToPublic(u: User): PublicUser {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    username: u.username,
    avatar: u.avatar,
    bio: u.bio,
    profileTheme: u.profileTheme,
  };
}

/** Восстановление шага регистрации после F5 / PWA (без полной сессии). */
function initialRegistrationState(): {
  step: "email" | "verify" | "profile";
  email: string;
  registrationNeedsCode: boolean;
} {
  if (typeof window === "undefined") {
    return { step: "email", email: "", registrationNeedsCode: false };
  }
  if (loadSession()) return { step: "email", email: "", registrationNeedsCode: false };
  /* JWT в cookie без JSON — ждём bootstrap /auth/me, не показываем черновик профиля */
  if (getAccessToken()) return { step: "email", email: "", registrationNeedsCode: false };
  const pending = readPendingProfileEmail();
  if (!pending) return { step: "email", email: "", registrationNeedsCode: false };
  const pendingStep = readPendingRegistrationStep();
  if (pendingStep === "profile") {
    return {
      step: "profile",
      email: pending,
      registrationNeedsCode: readPendingRegistrationCodeRequired(),
    };
  }
  /* verify или только email в storage (старый клиент) — экран кода для входа */
  return { step: "verify", email: pending, registrationNeedsCode: false };
}

function App() {
  /** Один вызов loadSession при монтировании — без повторов на каждом рендере. */
  const [authBoot] = useState(() => getInitialAuthState());
  const [currentUser, setCurrentUser] = useState<User | null>(authBoot.user);
  const [isAuthOpen, setIsAuthOpen] = useState(authBoot.isAuthOpen);
  const [authRegInitial] = useState(() => initialRegistrationState());
  const [authStep, setAuthStep] = useState<"email" | "verify" | "profile">(
    authRegInitial.step,
  );
  const [authEmail, setAuthEmail] = useState(authRegInitial.email);
  /** Код после успешного POST /auth/verify (резерв для нестандартных ответов). */
  const [authVerifyCode, setAuthVerifyCode] = useState("");
  /** Новый аккаунт: код подтверждения на форме профиля (письмо уже отправлено). */
  const [authRegistrationNeedsCode, setAuthRegistrationNeedsCode] = useState(
    authRegInitial.registrationNeedsCode,
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [selectedProfileUser, setSelectedProfileUser] =
    useState<PublicUser | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(
    defaultNotificationPrefs(),
  );

  useEffect(() => {
    if (!currentUser) return;
    setSelectedProfileUser((prev) => {
      if (!prev) return prev;
      if (!sameUserId(prev.id, currentUser.id)) return prev;
      return userToPublic(currentUser);
    });
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) {
      setNotificationPrefs(defaultNotificationPrefs());
      return;
    }
    setNotificationPrefs(loadNotificationPrefs(currentUser.id));
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser) return;
    saveNotificationPrefs(currentUser.id, notificationPrefs);
  }, [currentUser?.id, notificationPrefs]);
  const [tagCopiedToast, setTagCopiedToast] = useState(false);
  const tagCopiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [friendActionToast, setFriendActionToast] = useState<
    null | "request_sent" | "mutual" | "accepted"
  >(null);
  const friendToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, bumpTheme] = useReducer((x: number) => x + 1, 0);

  useVisualViewportCss();

  useEffect(() => {
    return () => {
      if (tagCopiedTimerRef.current) clearTimeout(tagCopiedTimerRef.current);
      if (friendToastTimerRef.current) clearTimeout(friendToastTimerRef.current);
    };
  }, []);

  const showTagCopied = useCallback(() => {
    if (tagCopiedTimerRef.current) clearTimeout(tagCopiedTimerRef.current);
    setTagCopiedToast(true);
    tagCopiedTimerRef.current = window.setTimeout(() => {
      setTagCopiedToast(false);
      tagCopiedTimerRef.current = null;
    }, 2200);
  }, []);

  const showFriendActionToast = useCallback(
    (scene: "request_sent" | "mutual" | "accepted") => {
      if (friendToastTimerRef.current) clearTimeout(friendToastTimerRef.current);
      setFriendActionToast(scene);
      friendToastTimerRef.current = window.setTimeout(() => {
        setFriendActionToast(null);
        friendToastTimerRef.current = null;
      }, 3200);
    },
    [],
  );

  const handleProfileLogout = useCallback(() => {
    clearSession();
    setCurrentUser(null);
    setSelectedProfileUser(null);
    clearPendingProfileEmail();
    setAuthStep("email");
    setAuthEmail("");
    setAuthRegistrationNeedsCode(false);
    setAuthError("");
    setIsAuthOpen(true);
  }, []);

  /** useMessenger выше, чем loadFriendsMeta — обновляем колбэк через ref. */
  const friendsMetaRefreshRef = useRef<() => void>(() => {});
  const forgetPeerRailRef = useRef<(peerId: string) => void>(() => {});
  /** Объявлен до useMessenger: sendMessage читает фото отсюда, если в опциях нет imageDataUrl. */
  const pendingChatImageRef = useRef<string | null>(null);

  const {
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
    deleteMessage,
    openPeerChat,
    selectAssistantChat,
    selectPeerChat,
    goBackToSidebar,
    removePeerChat,
    purgeDmChatOnServer,
    clearAssistantMessages,
  } = useMessenger(currentUser, {
    onFriendsUpdated: () => friendsMetaRefreshRef.current(),
    onRemoteChatPurged: (peerId) => forgetPeerRailRef.current(peerId),
    onPeersSynced: () => friendsMetaRefreshRef.current(),
    notificationPrefs,
    pendingImageDataUrlRef: pendingChatImageRef,
  });

  const [presenceTick, setPresenceTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setPresenceTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const peerHeaderPresence = useMemo(() => {
    if (!activePeer) return null;
    return peerPresenceLabel(activePeer.lastSeenAt, Date.now());
  }, [activePeer, presenceTick]);

  const { isEntering } = useMessageEntrance(activeChatId, activeMessages);

  const wideDesktopLayout = useWideDesktopLayout();

  const chatListRef = useRef<HTMLDivElement>(null);
  const chatListPullEnabled =
    !wideDesktopLayout && layoutView === "sidebar" && currentUser != null;
  const { pullPx: chatListPullPx, refreshing: chatListPullBusy } =
    useChatListPullRefresh({
      scrollElRef: chatListRef,
      enabled: chatListPullEnabled,
      layoutView,
      onRefresh: retrySyncPeers,
    });

  const {
    sidebarWidthPx,
    onResizerPointerDown,
    onResizerPointerMove,
    onResizerPointerUp,
    onResizerLostCapture,
  } = useSidebarResize();

  const rail = useRailStorage();
  forgetPeerRailRef.current = rail.forgetPeerRailState;
  const [railTab, setRailTab] = useState<RailTab>("all");
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [installDialogOpen, setInstallDialogOpen] = useState(false);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [sendActionsOpen, setSendActionsOpen] = useState(false);
  const [sendActionsPanel, setSendActionsPanel] = useState<"menu" | "schedule">("menu");
  const [scheduledAt, setScheduledAt] = useState("");
  const sendLongPressTimerRef = useRef<number | null>(null);
  const [replyingTo, setReplyingTo] = useState<LocalMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<LocalMessage | null>(null);
  const [msgMenu, setMsgMenu] = useState<{
    x: number;
    y: number;
    message: LocalMessage;
    /** Совпадает с выравниванием пузыря (исходящее / входящее). */
    isOwn: boolean;
  } | null>(null);
  const msgMenuRef = useRef<HTMLDivElement>(null);
  const msgMenuOpenedAtRef = useRef(0);
  const msgLongPressTimerRef = useRef<number | null>(null);
  const chatAttachmentInputRef = useRef<HTMLInputElement>(null);
  const [pendingChatImage, setPendingChatImage] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [photoViewerUrl, setPhotoViewerUrl] = useState<string | null>(null);

  useEffect(() => {
    if (wideDesktopLayout) setMobileRailOpen(false);
  }, [wideDesktopLayout]);

  const updatePendingChatImage = useCallback(
    (next: string | null) => {
      pendingChatImageRef.current = next;
      setPendingChatImage(next);
      clearComposerError();
    },
    [clearComposerError],
  );

  /**
   * После неудачного POST текст «нужен текст / text is required» может остаться,
   * хотя превью фото уже есть — для пользователя это противоречие. Сбрасываем такую ошибку.
   */
  useEffect(() => {
    if (!pendingChatImage || !composerError) return;
    const e = composerError.toLowerCase();
    if (
      e.includes("нужен текст") ||
      e.includes("текст или изображен") ||
      e.includes("text is required")
    ) {
      clearComposerError();
    }
  }, [pendingChatImage, composerError, clearComposerError]);

  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
    setMsgMenu(null);
    updatePendingChatImage(null);
    setAttachmentError(null);
    setPhotoViewerUrl(null);
  }, [activeChatId, updatePendingChatImage]);

  useEffect(() => {
    if (!photoViewerUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPhotoViewerUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photoViewerUrl]);

  useEffect(() => {
    if (!msgMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (Date.now() - msgMenuOpenedAtRef.current < 280) return;
      const el = msgMenuRef.current;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      setMsgMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMsgMenu(null);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [msgMenu]);

  const closeSendActions = useCallback(() => {
    setSendActionsOpen(false);
    setSendActionsPanel("menu");
  }, []);

  const openSendActions = useCallback(() => {
    setSendActionsOpen(true);
    setSendActionsPanel("menu");
  }, []);

  const clearReplyAndEdit = useCallback(() => {
    setReplyingTo(null);
    setEditingMessage(null);
  }, []);

  const baseDmSendOpts = useCallback(
    () => {
      const raw = pendingChatImageRef.current ?? pendingChatImage;
      const imageDataUrl =
        typeof raw === "string" && raw.trim() !== ""
          ? raw.trim()
          : undefined;
      return {
        replyToMessageId: editingMessage ? undefined : replyingTo?.id,
        editingMessageId: editingMessage?.id,
        imageDataUrl,
      };
    },
    [replyingTo, editingMessage, pendingChatImage],
  );

  const submitDialogMessage = useCallback(async () => {
    const ok = await sendMessage(baseDmSendOpts());
    if (ok) {
      clearReplyAndEdit();
      updatePendingChatImage(null);
      setAttachmentError(null);
      setSendActionsOpen(false);
      setSendActionsPanel("menu");
    }
  }, [sendMessage, baseDmSendOpts, clearReplyAndEdit, updatePendingChatImage]);

  const sendDefault = useCallback(() => {
    void submitDialogMessage();
  }, [submitDialogMessage]);

  const sendSilent = useCallback(async () => {
    const ok = await sendMessage({ ...baseDmSendOpts(), silent: true });
    if (ok) {
      clearReplyAndEdit();
      updatePendingChatImage(null);
      setAttachmentError(null);
      setSendActionsOpen(false);
      setSendActionsPanel("menu");
    }
  }, [sendMessage, baseDmSendOpts, clearReplyAndEdit, updatePendingChatImage]);

  const sendOnce = useCallback(async () => {
    const ok = await sendMessage({ ...baseDmSendOpts(), ephemeralSeconds: 5 });
    if (ok) {
      clearReplyAndEdit();
      updatePendingChatImage(null);
      setAttachmentError(null);
      setSendActionsOpen(false);
      setSendActionsPanel("menu");
    }
  }, [sendMessage, baseDmSendOpts, clearReplyAndEdit, updatePendingChatImage]);

  const sendScheduled = useCallback(async () => {
    if (!scheduledAt) return;
    const date = new Date(scheduledAt);
    if (Number.isNaN(date.getTime())) return;
    const ok = await sendMessage({
      ...baseDmSendOpts(),
      sendAt: date.toISOString(),
    });
    if (ok) {
      clearReplyAndEdit();
      updatePendingChatImage(null);
      setAttachmentError(null);
      setSendActionsOpen(false);
      setSendActionsPanel("menu");
    }
  }, [scheduledAt, sendMessage, baseDmSendOpts, clearReplyAndEdit, updatePendingChatImage]);

  const openChatAttachmentPicker = useCallback(() => {
    setAttachmentError(null);
    clearComposerError();
    chatAttachmentInputRef.current?.click();
  }, [clearComposerError]);

  const onChatAttachmentChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      try {
        setAttachmentError(null);
        const dataUrl = await processChatImageFile(f);
        updatePendingChatImage(dataUrl);
        setEditingMessage(null);
        window.setTimeout(() => {
          document.getElementById("composer-message-input")?.focus();
        }, 0);
      } catch (err) {
        setAttachmentError(
          err instanceof Error ? err.message : "Не удалось обработать фото",
        );
      }
    },
    [updatePendingChatImage],
  );

  const onComposerPasteImage = useCallback(
    async (file: File) => {
      if (activeChatId === "assistant") {
        setAttachmentError(
          "Фото можно отправлять только в личных чатах с пользователями",
        );
        return;
      }
      try {
        setAttachmentError(null);
        const dataUrl = await processChatImageFile(file);
        updatePendingChatImage(dataUrl);
        setEditingMessage(null);
        window.setTimeout(() => {
          document.getElementById("composer-message-input")?.focus();
        }, 0);
      } catch (err) {
        setAttachmentError(
          err instanceof Error ? err.message : "Не удалось обработать фото",
        );
      }
    },
    [activeChatId, updatePendingChatImage],
  );

  const startSendLongPress = useCallback(() => {
    if (sendLongPressTimerRef.current) {
      window.clearTimeout(sendLongPressTimerRef.current);
    }
    sendLongPressTimerRef.current = window.setTimeout(() => {
      setSendActionsOpen(true);
      sendLongPressTimerRef.current = null;
    }, 420);
  }, []);

  const cancelSendLongPress = useCallback(() => {
    if (!sendLongPressTimerRef.current) return;
    window.clearTimeout(sendLongPressTimerRef.current);
    sendLongPressTimerRef.current = null;
  }, []);

  const openMessageMenuAt = useCallback(
    (
      clientX: number,
      clientY: number,
      message: LocalMessage,
      isOwn: boolean,
    ) => {
      const mw = 220;
      const mh = 168;
      const gap = 10;
      const pad = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left: number;
      if (isOwn) {
        left = clientX - mw - gap;
        if (left < pad) {
          left = Math.max(pad, Math.min(clientX + gap, vw - mw - pad));
        }
      } else {
        left = clientX + gap;
        if (left + mw > vw - pad) {
          left = Math.max(pad, clientX - mw - gap);
        }
      }
      left = Math.max(pad, Math.min(left, vw - mw - pad));
      let top = clientY + gap;
      if (top + mh > vh - pad) {
        top = Math.max(pad, clientY - mh - gap);
      }
      top = Math.max(pad, Math.min(top, vh - mh - pad));
      msgMenuOpenedAtRef.current = Date.now();
      setMsgMenu({ x: left, y: top, message, isOwn });
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (!sendLongPressTimerRef.current) return;
      window.clearTimeout(sendLongPressTimerRef.current);
      sendLongPressTimerRef.current = null;
    };
  }, []);

  /** Узкий экран + список чатов: снять фокус с поля ввода в скрытом диалоге — иначе iOS оставляет клавиатуру и vv «сломанным». */
  useEffect(() => {
    if (wideDesktopLayout || layoutView !== "sidebar") return;
    const blurComposerInDialog = () => {
      const dialog = document.getElementById("dialog-pane");
      const ae = document.activeElement;
      if (!dialog || !ae || !(ae instanceof HTMLElement)) return;
      if (!dialog.contains(ae)) return;
      ae.blur();
      window.getSelection()?.removeAllRanges();
    };
    blurComposerInDialog();
    requestAnimationFrame(blurComposerInDialog);
    const blurTimer = window.setTimeout(blurComposerInDialog, 80);
    return () => window.clearTimeout(blurTimer);
  }, [layoutView, wideDesktopLayout]);

  useEffect(() => {
    if (wideDesktopLayout || layoutView !== "sidebar") return;
    window.dispatchEvent(new CustomEvent("nodum-layout-sidebar"));
  }, [layoutView, wideDesktopLayout]);

  const [chatMenu, setChatMenu] = useState<{
    peerId: string;
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const [deleteChatFlow, setDeleteChatFlow] = useState<{
    peerId: string;
    label: string;
    step: "choose" | "confirm_all";
  } | null>(null);
  const [deleteChatBusy, setDeleteChatBusy] = useState(false);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);

  const clearChatRowLongPress = useCallback(() => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }, []);

  const onChatRowPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const peerId = el.dataset.chatPeer;
    if (!peerId) return;
    const label = el.dataset.chatLabel ?? "";
    longPressFiredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      setChatMenu({
        peerId,
        label,
        x: e.clientX,
        y: e.clientY,
      });
      try {
        navigator.vibrate?.(14);
      } catch {
        /* ignore */
      }
    }, 520);
  }, []);

  const onChatRowPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!longPressStartRef.current || longPressTimerRef.current == null) {
        return;
      }
      const dx = e.clientX - longPressStartRef.current.x;
      const dy = e.clientY - longPressStartRef.current.y;
      if (dx * dx + dy * dy > 120) clearChatRowLongPress();
    },
    [clearChatRowLongPress],
  );

  const onChatRowPointerEnd = useCallback(() => {
    clearChatRowLongPress();
  }, [clearChatRowLongPress]);

  const onChatRowActivate = useCallback((open: () => void) => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    open();
  }, []);
  const [friendIds, setFriendIds] = useState<Set<string>>(() => new Set());
  const [incomingFriendPendingCount, setIncomingFriendPendingCount] =
    useState(0);
  const [incomingPendingUsers, setIncomingPendingUsers] = useState<
    PublicUser[]
  >([]);
  const [outgoingPendingUsers, setOutgoingPendingUsers] = useState<
    PublicUser[]
  >([]);
  const [friendRequestBusyId, setFriendRequestBusyId] = useState<string | null>(
    null,
  );
  const currentUserIdRef = useRef<string | undefined>(undefined);
  currentUserIdRef.current = currentUser?.id;

  useEffect(() => {
    if (!wideDesktopLayout) setRailTab("all");
  }, [wideDesktopLayout]);

  useEffect(() => {
    if (railTab !== "folders") {
      setActiveFolderId(null);
      return;
    }
    setActiveFolderId((prev) => {
      if (rail.folders.length === 0) return null;
      if (prev && rail.folders.some((f) => f.id === prev)) return prev;
      return rail.folders[0].id;
    });
  }, [railTab, rail.folders]);

  const loadFriendsMeta = useCallback(() => {
    const uid = currentUser?.id;
    if (!uid) {
      setFriendIds(new Set());
      setIncomingFriendPendingCount(0);
      setIncomingPendingUsers([]);
      setOutgoingPendingUsers([]);
      return;
    }
    void apiFetch("/api/v1/friends", { cache: "no-store" }).then(async (r) => {
      if (!r.ok) return;
      try {
        const j = (await r.json()) as {
          friends?: { id: string }[];
          incomingPendingCount?: number;
          incomingPending?: PublicUser[];
          outgoingPending?: PublicUser[];
        };
        if (currentUserIdRef.current !== uid) return;
        const ids = new Set((j.friends ?? []).map((x) => x.id));
        const raw = j.incomingPendingCount;
        const pending =
          typeof raw === "number" && Number.isFinite(raw)
            ? Math.max(0, Math.floor(raw))
            : 0;
        setFriendIds(ids);
        setIncomingFriendPendingCount(pending);
        setIncomingPendingUsers(
          Array.isArray(j.incomingPending) ? j.incomingPending : [],
        );
        setOutgoingPendingUsers(
          Array.isArray(j.outgoingPending) ? j.outgoingPending : [],
        );
      } catch {
        /* ignore */
      }
    });
  }, [currentUser?.id]);

  friendsMetaRefreshRef.current = loadFriendsMeta;

  useEffect(() => {
    loadFriendsMeta();
  }, [loadFriendsMeta]);

  /** Если WebSocket недоступен — периодически подтягиваем заявки в друзья. */
  useEffect(() => {
    if (!currentUser) return;
    const friendsPollTimer = window.setInterval(() => loadFriendsMeta(), 25_000);
    return () => clearInterval(friendsPollTimer);
  }, [currentUser?.id, loadFriendsMeta]);

  /** Вкладка снова активна / окно в фокусе — догоняем счётчик заявок (на случай сбоя WS). */
  useEffect(() => {
    if (!currentUser) return;
    const refresh = () => friendsMetaRefreshRef.current();
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [currentUser?.id]);

  const handleAcceptFriendRequest = useCallback(
    async (u: PublicUser) => {
      setFriendRequestBusyId(u.id);
      try {
        const r = await apiFetch("/api/v1/friends/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peerId: u.id }),
        });
        if (!r.ok) {
          window.alert("Не удалось принять заявку.");
          return;
        }
        loadFriendsMeta();
        openPeerChat(u);
      } finally {
        setFriendRequestBusyId(null);
      }
    },
    [loadFriendsMeta, openPeerChat],
  );

  const handleDeclineFriendRequest = useCallback(
    async (u: PublicUser) => {
      setFriendRequestBusyId(u.id);
      try {
        const r = await apiFetch("/api/v1/friends/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peerId: u.id }),
        });
        if (!r.ok) {
          window.alert("Не удалось отклонить заявку.");
          return;
        }
        loadFriendsMeta();
      } finally {
        setFriendRequestBusyId(null);
      }
    },
    [loadFriendsMeta],
  );

  const handleCancelOutgoingFriendRequest = useCallback(
    async (u: PublicUser) => {
      setFriendRequestBusyId(u.id);
      try {
        const r = await apiFetch("/api/v1/friends/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peerId: u.id }),
        });
        if (!r.ok) {
          window.alert("Не удалось отменить заявку.");
          return;
        }
        loadFriendsMeta();
      } finally {
        setFriendRequestBusyId(null);
      }
    },
    [loadFriendsMeta],
  );

  const visiblePeerOrder = useMemo(() => {
    const archived = new Set(rail.archivedPeerIds);
    const starred = new Set(rail.starredPeerIds);

    if (railTab === "archive") {
      return peerOrder.filter((id) => archived.has(id));
    }

    const nonArchived = peerOrder.filter((id) => !archived.has(id));

    if (railTab === "all") return nonArchived;
    if (railTab === "friends") {
      return nonArchived.filter((id) => friendIds.has(id));
    }
    if (railTab === "starred") {
      return nonArchived.filter((id) => starred.has(id));
    }
    if (railTab === "folders") {
      if (!activeFolderId) return [];
      const folder = rail.folders.find((f) => f.id === activeFolderId);
      if (!folder) return [];
      return nonArchived.filter((id) => folder.peerIds.includes(id));
    }
    return nonArchived;
  }, [
    peerOrder,
    railTab,
    rail.archivedPeerIds,
    rail.starredPeerIds,
    rail.folders,
    friendIds,
    activeFolderId,
  ]);

  const visiblePeerOrderSorted = useMemo(
    () => sortPeerIdsWithPinned(visiblePeerOrder, rail.pinnedPeerIds),
    [visiblePeerOrder, rail.pinnedPeerIds],
  );

  const closeChatMenu = useCallback(() => setChatMenu(null), []);

  const openChatContextMenu = useCallback(
    (e: React.MouseEvent, peerId: string, label: string) => {
      e.preventDefault();
      e.stopPropagation();
      setChatMenu({ peerId, label, x: e.clientX, y: e.clientY });
    },
    [],
  );

  const applyDeleteChatForMe = useCallback(
    (peerId: string) => {
      rail.forgetPeerRailState(peerId);
      if (peerId === "assistant") clearAssistantMessages();
      else removePeerChat(peerId);
      setDeleteChatFlow(null);
    },
    [rail, clearAssistantMessages, removePeerChat],
  );

  const runDeleteForEveryone = useCallback(async () => {
    if (!deleteChatFlow || deleteChatFlow.peerId === "assistant") return;
    setDeleteChatBusy(true);
    try {
      const r = await purgeDmChatOnServer(deleteChatFlow.peerId);
      if (!r.ok) {
        window.alert(
          r.status === 404
            ? "Пользователь не найден."
            : r.status === 403
              ? "Нет доступа к этому чату."
              : "Не удалось удалить переписку. Проверьте сеть и попробуйте снова.",
        );
        return;
      }
      rail.forgetPeerRailState(deleteChatFlow.peerId);
      setDeleteChatFlow(null);
    } finally {
      setDeleteChatBusy(false);
    }
  }, [deleteChatFlow, purgeDmChatOnServer, rail]);

  const handleMenuDownload = useCallback(() => {
    if (!chatMenu) return;
    const { peerId, label } = chatMenu;
    const safe = label.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 80);
    const suffix = Date.now();
    if (peerId === "assistant") {
      const txt = buildChatExportText({
        title: label,
        messages: assistantMessages,
        currentUserId: currentUser?.id,
        currentUserLabel:
          currentUser
            ? `${currentUser.firstName} ${currentUser.lastName ?? ""}`.trim() ||
              currentUser.username
            : "Я",
        peerUser: null,
      });
      downloadTextFile(`nodum_${safe}_${suffix}.txt`, txt);
      return;
    }
    const entry = userChats[peerId];
    if (!entry) return;
    const txt = buildChatExportText({
      title: label,
      messages: entry.messages,
      currentUserId: currentUser?.id,
      currentUserLabel:
        currentUser
          ? `${currentUser.firstName} ${currentUser.lastName ?? ""}`.trim() ||
            currentUser.username
          : "Я",
      peerUser: entry.user,
    });
    downloadTextFile(`nodum_${safe}_${suffix}.txt`, txt);
  }, [chatMenu, assistantMessages, currentUser, userChats]);

  const handleMenuCreateFolder = useCallback(() => {
    if (!chatMenu) return;
    const peerId = chatMenu.peerId;
    const name = window.prompt("Название папки");
    if (!name) return;
    const nid = rail.addFolder(name.trim());
    if (nid) rail.setPeerFolder(peerId, nid);
  }, [chatMenu, rail]);

  const showAssistantInList = useMemo(() => {
    const starred = new Set(rail.starredPeerIds);
    const archived = new Set(rail.archivedPeerIds);
    if (railTab === "all") return true;
    if (railTab === "friends") return false;
    if (railTab === "archive") return archived.has("assistant");
    if (railTab === "starred") return starred.has("assistant");
    if (railTab === "folders") {
      if (!activeFolderId) return false;
      const folder = rail.folders.find((f) => f.id === activeFolderId);
      return folder ? folder.peerIds.includes("assistant") : false;
    }
    return true;
  }, [railTab, rail.starredPeerIds, rail.archivedPeerIds, rail.folders, activeFolderId]);

  const sidebarTier = useMemo(
    () => getSidebarTier(wideDesktopLayout, sidebarWidthPx),
    [wideDesktopLayout, sidebarWidthPx],
  );

  /** Узкий сайдбар (tier ≥ 3): без обрезанных подписей в списке — только аватары по центру; поиск — иконка. */
  const sidebarIconsOnly =
    wideDesktopLayout && sidebarTier >= 3;

  const feedListRef = useRef<HTMLUListElement>(null);
  const dialogPaneRef = useRef<HTMLElement>(null);

  const scrollFeedToBottom = useCallback((opts?: { smooth?: boolean }) => {
    const el = feedListRef.current;
    if (!el) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const smooth = Boolean(opts?.smooth) && !reduce;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);

  useNarrowDialogSwipe({
    enabled: !wideDesktopLayout,
    dialogOpen: layoutView === "dialog",
    dialogRef: dialogPaneRef,
    onRequestClose: goBackToSidebar,
  });

  useLayoutEffect(() => {
    scrollFeedToBottom();
  }, [activeChatId, activeMessages, layoutView, scrollFeedToBottom]);

  useEffect(() => {
    if (wideDesktopLayout) return;
    let vvTimer: ReturnType<typeof setTimeout> | null = null;
    const onVv = () => {
      if (vvTimer != null) window.clearTimeout(vvTimer);
      /* После анимации клавиатуры — одна плавная прокрутка к низу (без «дёрганья»). */
      vvTimer = window.setTimeout(() => {
        vvTimer = null;
        requestAnimationFrame(() => {
          scrollFeedToBottom({ smooth: true });
        });
      }, 72);
    };
    window.addEventListener("nodum-vv-changed", onVv);
    return () => {
      if (vvTimer != null) window.clearTimeout(vvTimer);
      window.removeEventListener("nodum-vv-changed", onVv);
    };
  }, [wideDesktopLayout, scrollFeedToBottom]);

  useEffect(() => {
    const onTheme = () => bumpTheme();
    window.addEventListener("nodum-app-theme-changed", onTheme);
    return () => window.removeEventListener("nodum-app-theme-changed", onTheme);
  }, []);

  useEffect(() => {
    const session = loadSession();
    const token = getAccessToken();
    const hasCachedUser = Boolean(session?.user?.id);
    let cleaned = false;

    const bootstrapAuth = (accessToken: string) => {
      const ctrl = new AbortController();
      const watchdog = window.setTimeout(() => {
        if (cleaned) return;
        if (!hasCachedUser) {
          console.warn("[Auth] /auth/me watchdog timeout -> open auth");
          setCurrentUser(null);
          setIsAuthOpen(true);
        }
        try {
          ctrl.abort();
        } catch {
          /* ignore */
        }
      }, 5500);
      void (async () => {
        try {
          const r = await apiFetch("/api/v1/auth/me", { cache: "no-store", signal: ctrl.signal });
          window.clearTimeout(watchdog);
          if (cleaned) return;
          if (r.ok) {
            const u = (await r.json()) as User;
            saveSession({ user: u, accessToken });
            setCurrentUser(u);
            setIsAuthOpen(false);
          } else if (r.status === 401) {
            clearSession();
            setCurrentUser(null);
            setIsAuthOpen(true);
          } else {
            /* 5xx/404/прокси: не сбрасываем сессию — иначе обновление страницы выкидывает на вход */
            console.warn(
              "[Auth] /auth/me неуспешно, сессия сохранена:",
              r.status,
            );
            if (!hasCachedUser) {
              setCurrentUser(null);
              setIsAuthOpen(true);
            }
          }
        } catch (e) {
          window.clearTimeout(watchdog);
          if (cleaned) return;
          /* Сеть недоступна — остаёмся залогиненными по кэшу */
          console.warn("[Auth] /auth/me сеть, сессия сохранена:", e);
          if (!hasCachedUser) {
            setCurrentUser(null);
            setIsAuthOpen(true);
          }
        }
      })();
      return () => {
        window.clearTimeout(watchdog);
        try {
          ctrl.abort();
        } catch {
          /* ignore */
        }
      };
    };

    if (session) {
      const dispose = bootstrapAuth(session.accessToken);
      return () => {
        cleaned = true;
        dispose();
      };
    }
    if (token) {
      /* JWT только в cookie (часть мобильных браузеров теряет localStorage при F5) */
      const dispose = bootstrapAuth(token);
      return () => {
        cleaned = true;
        dispose();
      };
    }
    const legacy = readLegacyUserJson();
    if (legacy) {
      void (async () => {
        try {
          const user = JSON.parse(legacy) as User;
          const email = user.email;
          if (!email) {
            setIsAuthOpen(true);
            return;
          }
          const { ok, data } = await requestAuthByEmail(email);
          if (ok && data?.user && typeof data.accessToken === "string") {
            saveSession({ user: data.user, accessToken: data.accessToken });
            setCurrentUser(data.user);
            setIsAuthOpen(false);
            return;
          }
        } catch {
          /* ignore */
        }
        setIsAuthOpen(true);
      })();
      return () => {
        cleaned = true;
      };
    }
    setIsAuthOpen(true);
    return () => {
      cleaned = true;
    };
  }, []);

  const handleAuthEmailSubmit = useCallback(async (email: string) => {
    setAuthLoading(true);
    setAuthError("");
    try {
      const { ok, data } = await requestAuthByEmail(email);
      if (!ok) {
        setAuthError(data?.error ?? "Не удалось войти");
        return;
      }
      if (!data) {
        setAuthError("Пустый ответ сервера");
        return;
      }
      /* Полный ответ входа */
      if (data.user && typeof data.accessToken === "string") {
        saveSession({ user: data.user, accessToken: data.accessToken });
        setCurrentUser(data.user);
        setIsAuthOpen(false);
        setAuthStep("email");
        setAuthRegistrationNeedsCode(false);
        return;
      }
      /* Только JWT (user отрезан прокси / другой формат) — подтягиваем профиль через /auth/me */
      if (typeof data.accessToken === "string" && !data.user) {
        const u = await fetchUserByAccessToken(data.accessToken);
        if (u) {
          saveSession({ user: u, accessToken: data.accessToken });
          setCurrentUser(u);
          setIsAuthOpen(false);
          setAuthStep("email");
          setAuthRegistrationNeedsCode(false);
          return;
        }
        setAuthError(
          "Сессия не подтвердилась. Обновите страницу или попробуйте позже.",
        );
        return;
      }
      if (data.user && typeof data.accessToken !== "string") {
        setAuthError(
          "Не удалось войти: сервер не выдал сессию для этого аккаунта. Обновите страницу или проверьте, что API обновлён и перезапущен.",
        );
        return;
      }
      /* Существующий аккаунт: код на почте → отдельный экран ввода кода (вход). */
      if (data.accountExists === true && data.codeSent === true) {
        const norm = normalizeEmail(email) ?? email;
        setAuthEmail(norm);
        setAuthVerifyCode("");
        setAuthRegistrationNeedsCode(false);
        writePendingRegistration(norm, "verify", "login");
        setAuthStep("verify");
        return;
      }
      /* Новый пользователь: профиль + код на той же форме (после логина); dev без письма — без поля кода */
      if (data.accountExists === false) {
        const norm = normalizeEmail(email) ?? email;
        setAuthEmail(norm);
        setAuthVerifyCode("");
        const needsCode = data.codeSent === true;
        setAuthRegistrationNeedsCode(needsCode);
        writePendingRegistration(norm, "profile", "register", {
          codeRequired: needsCode,
        });
        setAuthStep("profile");
        return;
      }
      if (
        data.accountExists == null &&
        !data.user &&
        typeof data.accessToken !== "string" &&
        (data as { success?: boolean }).success === true
      ) {
        const norm = normalizeEmail(email) ?? email;
        setAuthEmail(norm);
        setAuthRegistrationNeedsCode(false);
        writePendingRegistration(norm, "profile", "register", {
          codeRequired: false,
        });
        setAuthStep("profile");
        return;
      }
      setAuthError("Не удалось определить статус аккаунта. Обновите страницу.");
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleResendVerificationCode = useCallback(async () => {
    const raw = normalizeEmail(authEmail) ?? authEmail;
    if (!raw) return;
    setAuthLoading(true);
    setAuthError("");
    try {
      const { ok, data } = await requestAuthByEmail(raw);
      if (!ok) {
        setAuthError(data?.error ?? "Не удалось отправить код");
        return;
      }
      if (data?.codeSent !== true) {
        setAuthError(
          "Письмо с кодом не отправлено. Проверьте SMTP в настройках API или откройте другой адрес.",
        );
      }
    } finally {
      setAuthLoading(false);
    }
  }, [authEmail]);

  const handleVerifyCodeSubmit = useCallback(
    async (code: string) => {
      const email = normalizeEmail(authEmail) ?? authEmail;
      if (!email) {
        setAuthError("Введите email снова.");
        setAuthStep("email");
        clearPendingProfileEmail();
        setAuthRegistrationNeedsCode(false);
        return;
      }
      setAuthLoading(true);
      setAuthError("");
      try {
        const { ok, status, data } = await requestVerifyEmail(email, code);
        if (!ok) {
          setAuthError(
            data?.error ??
              (status === 400 ? "Неверный или просроченный код" : "Ошибка проверки"),
          );
          return;
        }
        if (!data) {
          setAuthError("Пустой ответ сервера");
          return;
        }
        if (data.exists === true && typeof data.accessToken === "string") {
          let u = data.user ?? null;
          if (!u) u = await fetchUserByAccessToken(data.accessToken);
          if (u) {
            saveSession({ user: u, accessToken: data.accessToken });
            setCurrentUser(u);
            setIsAuthOpen(false);
            setAuthStep("email");
            clearPendingProfileEmail();
            setAuthVerifyCode("");
            setAuthRegistrationNeedsCode(false);
            return;
          }
        }
        if (data.exists === false) {
          setAuthVerifyCode(code);
          setAuthRegistrationNeedsCode(true);
          writePendingRegistration(email, "profile", "register", {
            codeRequired: true,
          });
          setAuthStep("profile");
          return;
        }
        setAuthError("Не удалось подтвердить код");
      } finally {
        setAuthLoading(false);
      }
    },
    [authEmail],
  );

  const handleProfileRegister = useCallback(
    async (
      firstName: string,
      lastName: string,
      username: string,
      verificationCode?: string,
    ) => {
      const email = normalizeEmail(authEmail) ?? authEmail;
      if (!email) {
        setAuthError("Сессия шага регистрации сброшена. Введите email снова.");
        setAuthStep("email");
        clearPendingProfileEmail();
        setAuthRegistrationNeedsCode(false);
        return;
      }
      setAuthLoading(true);
      setAuthError("");
      try {
        const codeCombined =
          (verificationCode ?? "").trim() || authVerifyCode.trim() || undefined;
        const { ok, status, data } = await requestRegisterByEmail({
          email,
          firstName,
          lastName: lastName || undefined,
          username,
          code: codeCombined,
        });
        if (!ok) {
          const errText = data?.error ?? "";
          if (status === 409 || isEmailAlreadyRegisteredError(errText)) {
            const login = await requestAuthByEmail(email);
            const tok = login.data?.accessToken;
            if (login.ok && typeof tok === "string") {
              let u = login.data?.user ?? null;
              if (!u) u = await fetchUserByAccessToken(tok);
              if (u) {
                saveSession({ user: u, accessToken: tok });
                setCurrentUser(u);
                setIsAuthOpen(false);
                setAuthStep("email");
                clearPendingProfileEmail();
                setAuthVerifyCode("");
                setAuthRegistrationNeedsCode(false);
                return;
              }
            }
            setAuthError(
              "Этот email уже зарегистрирован. Нажмите «Другой адрес» и введите почту снова — откроется вход.",
            );
            return;
          }
          setAuthError(errText || "Ошибка регистрации");
          return;
        }
        if (!data) {
          setAuthError("Пустой ответ сервера");
          return;
        }
        if (data.user && typeof data.accessToken === "string") {
          saveSession({ user: data.user, accessToken: data.accessToken });
          setCurrentUser(data.user);
          setIsAuthOpen(false);
          setAuthStep("email");
          clearPendingProfileEmail();
          setAuthVerifyCode("");
          setAuthRegistrationNeedsCode(false);
          return;
        }
        setAuthError("Некорректный ответ сервера");
      } finally {
        setAuthLoading(false);
      }
    },
    [authEmail, authVerifyCode],
  );

  return (
    <>
      {tagCopiedToast ? (
        <div className="tag-copied-toast" role="status" aria-live="polite">
          Тег скопирован
        </div>
      ) : null}
      {friendActionToast ? (
        <div
          className={`friend-action-toast friend-action-toast--${friendActionToast}`}
          role="status"
          aria-live="polite"
        >
          <span className="friend-action-toast__icon" aria-hidden="true">
            ✓
          </span>
          <span className="friend-action-toast__text">
            {friendActionToast === "request_sent"
              ? "Заявка в друзья отправлена"
              : friendActionToast === "mutual"
                ? "Теперь вы в друзьях"
                : "Заявка принята — вы в друзьях"}
          </span>
        </div>
      ) : null}
      <AppInstallDialog
        open={installDialogOpen}
        onOpenChange={setInstallDialogOpen}
      />
      <ThemeBootstrap />
      <ChatThemeDialog />
      {/*
        Оболочка: #root → .app-shell → баннер + main.layout — одна высота экрана без роста body.
        Сайдбар | ресайзер | чат — сетка на десктопе; скролл только .chat-list и .feed.
      */}
      <div className="app-shell">
        {syncError && currentUser ? (
          <div className="sync-error-banner" role="alert">
            <span className="sync-error-banner__text">{syncError}</span>
            <button
              type="button"
              className="sync-error-banner__retry"
              onClick={retrySyncPeers}
            >
              Повторить
            </button>
          </div>
        ) : null}
        <main
          className={
            "layout" + (wideDesktopLayout ? " layout--with-rail" : "")
          }
          id="layout"
          data-view={layoutView}
          style={
            wideDesktopLayout
              ? ({
                  "--sidebar-w": `${sidebarWidthPx}px`,
                  "--rail-w": "56px",
                } as CSSProperties)
              : undefined
          }
        >
          <AppRail
            active={railTab}
            onChange={setRailTab}
            onInstallClick={() => setInstallDialogOpen(true)}
            hidden={!wideDesktopLayout}
            incomingFriendRequests={incomingFriendPendingCount}
          />
          <aside
            className={
              "sidebar" +
              (wideDesktopLayout && sidebarTier >= 2 ? " sidebar--narrow" : "") +
              (wideDesktopLayout && sidebarTier >= 3 ? " sidebar--icons-only" : "")
            }
            data-sidebar-tier={wideDesktopLayout ? sidebarTier : 0}
            aria-label="Список чатов"
            inert={!wideDesktopLayout && layoutView === "dialog"}
          >
            <div className="sidebar-head">
              <div className="sidebar-head-leading">
                {!wideDesktopLayout ? (
                  <>
                    <button
                      type="button"
                      className="btn-mobile-rail"
                      aria-expanded={mobileRailOpen}
                      aria-controls="mobile-rail-dialog"
                      title="Разделы"
                      aria-label="Разделы: чаты, друзья, папки, избранное, архив"
                      onClick={() => setMobileRailOpen(true)}
                    >
                      <span className="btn-mobile-rail__icon" aria-hidden />
                    </button>
                    <MobileRailDialog
                      open={mobileRailOpen}
                      onOpenChange={setMobileRailOpen}
                      active={railTab}
                      onSelect={setRailTab}
                      onInstallClick={() => setInstallDialogOpen(true)}
                      incomingFriendRequests={incomingFriendPendingCount}
                    />
                  </>
                ) : null}
                <div className="brand-lockup" title="Nodum">
                <svg
                  className="logo-mark"
                  width="40"
                  height="40"
                  viewBox="0 0 36 36"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient
                      id="nodum-n"
                      x1="6"
                      y1="4"
                      x2="28"
                      y2="30"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#7d8fb0" />
                      <stop offset="1" stopColor="#3d4d66" />
                    </linearGradient>
                    <filter
                      id="nodum-pulse"
                      x="-30%"
                      y="-30%"
                      width="160%"
                      height="160%"
                    >
                      <feGaussianBlur stdDeviation="0.6" result="b" />
                      <feMerge>
                        <feMergeNode in="b" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <path
                    d="M8 28V8L28 28V8"
                    stroke="url(#nodum-n)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <circle
                    cx="28"
                    cy="8"
                    r="3.5"
                    fill="#34d399"
                    filter="url(#nodum-pulse)"
                    opacity="0.95"
                  />
                  <circle cx="28" cy="8" r="1.25" fill="#ecfdf5" />
                </svg>
                <span className="brand-wordmark-slot">
                  <span className="brand-wordmark">Nodum</span>
                </span>
              </div>
              </div>
              {sidebarIconsOnly ? (
                <UserSearch
                  iconOnly
                  currentUserId={currentUser?.id}
                  onSelectUser={openPeerChat}
                />
              ) : null}
              <div className="sidebar-head-actions">
                <button
                  type="button"
                  className="btn-app-theme"
                  id="btn-app-theme"
                  title={
                    getAppTheme() === "dark"
                      ? "Переключить на светлую тему"
                      : "Переключить на тёмную тему"
                  }
                  aria-label={
                    getAppTheme() === "dark"
                      ? "Переключить на светлую тему"
                      : "Переключить на тёмную тему"
                  }
                >
                  <span className="btn-app-theme__icon" aria-hidden="true">
                    {getAppTheme() === "dark" ? "🌙" : "☀"}
                  </span>
                </button>
                {currentUser ? (
                  wideDesktopLayout && sidebarTier >= 3 ? (
                    <button
                      type="button"
                      className="btn-sidebar-user-avatar"
                      title={publicUserDisplayName(currentUser)}
                      aria-label={`Профиль: ${publicUserDisplayName(currentUser)}`}
                      onClick={() =>
                        setSelectedProfileUser(userToPublic(currentUser))
                      }
                    >
                      {currentUser.avatar ? (
                        <img src={currentUser.avatar} alt="" />
                      ) : (
                        <span>
                          {currentUser.firstName.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </button>
                  ) : (
                    <ProfileLoginButton
                      className="btn-node btn-node--login"
                      username={currentUser.username}
                      displayName={publicUserDisplayName(currentUser)}
                      onOpenProfile={() =>
                        setSelectedProfileUser(userToPublic(currentUser))
                      }
                      onTagCopied={showTagCopied}
                    />
                  )
                ) : wideDesktopLayout && sidebarTier >= 3 ? (
                  <button
                    type="button"
                    className="btn-sidebar-user-avatar btn-sidebar-user-avatar--placeholder"
                    title="Войти"
                    aria-label="Войти"
                    onClick={() => {
                      clearPendingProfileEmail();
                      setAuthStep("email");
                      setAuthEmail("");
                      setAuthRegistrationNeedsCode(false);
                      setAuthError("");
                      setIsAuthOpen(true);
                    }}
                  >
                    <span aria-hidden>⎆</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-node"
                    id="btn-my-node"
                    onClick={() => {
                      clearPendingProfileEmail();
                      setAuthStep("email");
                      setAuthEmail("");
                      setAuthRegistrationNeedsCode(false);
                      setAuthError("");
                      setIsAuthOpen(true);
                    }}
                  >
                    Моя Нода
                  </button>
                )}
              </div>
            </div>

            {!sidebarIconsOnly ? (
              <UserSearch
                currentUserId={currentUser?.id}
                onSelectUser={openPeerChat}
              />
            ) : null}

            {railTab === "folders" ? (
              <div className="folder-rail-bar">
                {rail.folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={
                      "folder-rail-bar__chip" +
                      (activeFolderId === f.id
                        ? " folder-rail-bar__chip--active"
                        : "")
                    }
                    onClick={() => setActiveFolderId(f.id)}
                    title={f.name}
                  >
                    {f.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="folder-rail-bar__add"
                  title="Новая папка"
                  aria-label="Новая папка"
                  onClick={() => {
                    const n = window.prompt("Название папки");
                    if (n) {
                      const nid = rail.addFolder(n);
                      if (nid) setActiveFolderId(nid);
                    }
                  }}
                >
                  +
                </button>
              </div>
            ) : null}

            <div
              className="chat-list"
              ref={chatListRef}
              role="navigation"
              aria-label="Чаты"
            >
              {!wideDesktopLayout && layoutView === "sidebar" ? (
                <div
                  className="chat-list-ptr-track"
                  style={{
                    height: chatListPullBusy ? 42 : chatListPullPx,
                  }}
                  aria-hidden
                >
                  <span
                    className={
                      "chat-list-ptr-dot" +
                      (chatListPullBusy || chatListPullPx >= 56
                        ? " chat-list-ptr-dot--armed"
                        : "")
                    }
                  />
                </div>
              ) : null}
              {railTab === "friends" ? (
                <>
                  <IncomingFriendRequests
                    users={incomingPendingUsers}
                    onAccept={handleAcceptFriendRequest}
                    onDecline={handleDeclineFriendRequest}
                    busyPeerId={friendRequestBusyId}
                  />
                  <OutgoingFriendRequests
                    users={outgoingPendingUsers}
                    onCancel={handleCancelOutgoingFriendRequest}
                    busyPeerId={friendRequestBusyId}
                  />
                </>
              ) : null}
              {showAssistantInList ? (
                <div
                  role="button"
                  tabIndex={0}
                  className={
                    "chat-item" +
                    (activeChatId === "assistant" ? " active" : "") +
                    (rail.mutedPeerIds.includes("assistant")
                      ? " chat-item--muted"
                      : "") +
                    (rail.pinnedPeerIds.includes("assistant")
                      ? " chat-item--pinned"
                      : "")
                  }
                  data-chat-peer="assistant"
                  data-chat-label="Ассистент Nodum"
                  onClick={() => onChatRowActivate(selectAssistantChat)}
                  onContextMenu={(e) =>
                    openChatContextMenu(e, "assistant", "Ассистент Nodum")
                  }
                  onPointerDown={onChatRowPointerDown}
                  onPointerMove={onChatRowPointerMove}
                  onPointerUp={onChatRowPointerEnd}
                  onPointerCancel={onChatRowPointerEnd}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onChatRowActivate(selectAssistantChat);
                    }
                  }}
                >
                  {rail.pinnedPeerIds.includes("assistant") ? (
                    <span
                      className="chat-item-pin-badge"
                      title="Закреплён"
                      aria-label="Закреплён"
                    >
                      <ChatRowPinIcon className="chat-item-pin-icon" />
                    </span>
                  ) : null}
                  <div className="chat-item-avatar-slot">
                    {rail.starredPeerIds.includes("assistant") ? (
                      <ChatRowFavoriteStarIcon
                        className="chat-item-favorite-star"
                        aria-label="В избранном"
                      />
                    ) : null}
                    <div className="avatar avatar--assistant">
                      N<span className="avatar-theme-dot"></span>
                    </div>
                  </div>
                  <div className="chat-meta">
                    <div className="chat-top">
                      <strong className="chat-item-title">
                        <FitWordsText text="Ассистент Nodum" />
                      </strong>
                      <div className="chat-item-time-stack">
                        <span className="chat-item-time">
                          {(() => {
                            const assistantLastTs = lastActivityAt(assistantMessages);
                            return assistantLastTs > 0 ? formatMsgTime(assistantLastTs) : "—";
                          })()}
                        </span>
                        {rail.mutedPeerIds.includes("assistant") ? (
                          <ChatRowMutedBellIcon
                            className="chat-item-muted-bell"
                            aria-label="Уведомления выключены"
                          />
                        ) : null}
                      </div>
                    </div>
                    <div className="chat-preview-row">
                      <p className="chat-item-preview-line">
                        {lastPreview(assistantMessages)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {visiblePeerOrderSorted.length === 0 &&
              !showAssistantInList &&
              railEmptyHint(railTab, rail.folders.length) &&
              !(
                railTab === "friends" &&
                (incomingPendingUsers.length > 0 ||
                  outgoingPendingUsers.length > 0)
              ) ? (
                <div className="rail-list-empty">
                  {railEmptyHint(railTab, rail.folders.length)}
                </div>
              ) : null}

              {visiblePeerOrderSorted.map((id) => {
                const entry = userChats[id];
                if (!entry) return null;
                const { user, messages } = entry;
                const label =
                  `${user.firstName} ${user.lastName ?? ""}`.trim() ||
                  user.username;
                const activity = lastActivityAt(messages);
                const timeLabel = activity > 0 ? formatMsgTime(activity) : "—";
                const cursor = currentUser
                  ? getPeerLastOpenedCursor(id, peerLastOpenedAt)
                  : 0;
                const unread =
                  currentUser != null
                    ? unreadIncomingCount(messages, id, currentUser.id, cursor)
                    : 0;
                const hasUnread = unread > 0;
                return (
                  <div
                    key={id}
                    role="button"
                    tabIndex={0}
                    className={
                      "chat-item" +
                      (activeChatId === id ? " active" : "") +
                      (hasUnread ? " chat-item--unread" : "") +
                      (rail.mutedPeerIds.includes(id) ? " chat-item--muted" : "") +
                      (rail.pinnedPeerIds.includes(id) ? " chat-item--pinned" : "")
                    }
                    data-chat-peer={id}
                    data-chat-label={label}
                    onClick={() =>
                      onChatRowActivate(() => selectPeerChat(id))
                    }
                    onContextMenu={(e) => openChatContextMenu(e, id, label)}
                    onPointerDown={onChatRowPointerDown}
                    onPointerMove={onChatRowPointerMove}
                    onPointerUp={onChatRowPointerEnd}
                    onPointerCancel={onChatRowPointerEnd}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onChatRowActivate(() => selectPeerChat(id));
                      }
                    }}
                  >
                    {rail.pinnedPeerIds.includes(id) ? (
                      <span
                        className="chat-item-pin-badge"
                        title="Закреплён"
                        aria-label="Закреплён"
                      >
                        <ChatRowPinIcon className="chat-item-pin-icon" />
                      </span>
                    ) : null}
                    <div className="chat-item-avatar-slot">
                      {rail.starredPeerIds.includes(id) ? (
                        <ChatRowFavoriteStarIcon
                          className="chat-item-favorite-star"
                          aria-label="В избранном"
                        />
                      ) : null}
                      <div className="avatar avatar--peer">
                        {user.avatar ? (
                          <img src={user.avatar} alt="" />
                        ) : (
                          user.firstName.charAt(0).toUpperCase()
                        )}
                        <span className="avatar-theme-dot"></span>
                      </div>
                    </div>
                    <div className="chat-meta">
                      <div className="chat-top">
                        <strong className="chat-item-title">
                          <FitWordsText text={label} />
                        </strong>
                        <div className="chat-item-time-stack">
                          <span className="chat-item-time">{timeLabel}</span>
                          {rail.mutedPeerIds.includes(id) ? (
                            <ChatRowMutedBellIcon
                              className="chat-item-muted-bell"
                              aria-label="Уведомления выключены"
                            />
                          ) : null}
                        </div>
                      </div>
                      <div className="chat-preview-row">
                        <p className="chat-item-preview-line">
                          {lastPreview(messages)}
                        </p>
                        {hasUnread ? (
                          <span
                            className="chat-item-unread"
                            aria-label={`Непрочитанных сообщений: ${unread}`}
                          >
                            {unread > 99 ? "99+" : unread}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {wideDesktopLayout ? (
            <div
              className="layout-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину списка чатов"
              tabIndex={0}
              onPointerDown={onResizerPointerDown}
              onPointerMove={onResizerPointerMove}
              onPointerUp={onResizerPointerUp}
              onPointerCancel={onResizerPointerUp}
              onLostPointerCapture={onResizerLostCapture}
            />
          ) : null}

          <section
            className="dialog"
            aria-label="Переписка"
            id="dialog-pane"
            ref={dialogPaneRef}
          >
            <header className="dialog-header">
              <button
                type="button"
                className="btn-icon btn-back"
                aria-label="Назад к списку"
                onClick={goBackToSidebar}
              >
                ←
              </button>
              {activePeer ? (
                <button
                  type="button"
                  className="dialog-header-main dialog-header-main--peer"
                  aria-label="Открыть профиль собеседника"
                  onClick={() => setSelectedProfileUser({ ...activePeer })}
                >
                  <div className="avatar avatar--peer">
                    {activePeer.avatar ? (
                      <img src={activePeer.avatar} alt="" />
                    ) : (
                      activePeer.firstName.charAt(0).toUpperCase()
                    )}
                    <span
                      className={
                        peerHeaderPresence?.online
                          ? "avatar-theme-dot avatar-theme-dot--online"
                          : "avatar-theme-dot avatar-theme-dot--offline"
                      }
                    />
                  </div>
                  <div className="dialog-header-text">
                    <strong>
                      {`${activePeer.firstName} ${activePeer.lastName ?? ""}`.trim() ||
                        activePeer.username}
                    </strong>
                    <p>@{activePeer.username}</p>
                    {peerHeaderPresence ? (
                      <p className="dialog-header-presence">
                        {peerHeaderPresence.text}
                      </p>
                    ) : null}
                  </div>
                </button>
              ) : (
                <div className="dialog-header-main">
                  <div className="avatar avatar--assistant">
                    N
                    <span className="avatar-theme-dot avatar-theme-dot--online" />
                  </div>
                  <div className="dialog-header-text dialog-header-text--assistant">
                    <div className="dialog-header-title-row">
                      <strong>Ассистент Nodum</strong>
                      <span className="dialog-header-assistant-badge">
                        ИИ помощник
                      </span>
                    </div>
                    <p>в сети</p>
                  </div>
                </div>
              )}
              <div className="dialog-header-actions">
                <button
                  type="button"
                  className="btn-chat-preset"
                  id="btn-chat-theme"
                  title="Тема этого чата"
                >
                  <span className="btn-chat-preset__icon">◐</span>
                </button>
              </div>
            </header>

            <div className="feed-pane" id="feed-pane" data-pattern="nodum">
              {activeMessages.length === 0 ? (
                <div className="feed-empty">
                  <div className="feed-empty-title">Нет сообщений</div>
                  <div className="feed-empty-hint">
                    Напишите первое сообщение ниже
                  </div>
                </div>
              ) : null}
              <ul
                className="feed"
                id="feed"
                ref={feedListRef}
                hidden={activeMessages.length === 0}
              >
                {activeMessages.map((m) => {
                  /* Свои — только при явном senderId текущего пользователя (как в Telegram). */
                  const isSelf = Boolean(
                    currentUser &&
                      m.senderId &&
                      sameUserId(m.senderId, currentUser.id),
                  );
                  const created =
                    typeof m.createdAt === "number"
                      ? m.createdAt
                      : Date.parse(String(m.createdAt));
                  const iso = Number.isNaN(created)
                    ? undefined
                    : new Date(created).toISOString();
                  const entering = isEntering(m.id);
                  const receipt =
                    isSelf &&
                    activeChatId !== "assistant" &&
                    activePeer
                      ? dmReceiptState(m, activePeer.id)
                      : null;
                  /**
                   * Лоадер только на время POST. После ответа сервера: одна галочка
                   * («Отправлено» / «Доставлено»), две — «Прочитано».
                   */
                  const statusPending =
                    isSelf &&
                    activeChatId !== "assistant" &&
                    activePeer != null &&
                    Boolean(m.sending);
                  const metaWide =
                    isSelf &&
                    activeChatId !== "assistant" &&
                    activePeer != null;
                  const quote = replyQuoteFor(
                    m,
                    activeMessages,
                    currentUser,
                    activePeer,
                  );
                  const peerMenu = activeChatId !== "assistant";
                  return (
                    <li
                      key={m.id}
                      className={
                        "message" +
                        (isSelf ? " message--out self" : " message--in peer") +
                        (entering
                          ? " message--enter message--enter--" +
                            (isSelf ? "out" : "in")
                          : "")
                      }
                    >
                      <div
                        className={
                          "message-bubble-wrap" +
                          (peerMenu ? " message-bubble-wrap--menu" : "")
                        }
                        {...(peerMenu
                          ? {
                              onContextMenu: (e: {
                                preventDefault: () => void;
                                clientX: number;
                                clientY: number;
                              }) => {
                                e.preventDefault();
                                openMessageMenuAt(
                                  e.clientX,
                                  e.clientY,
                                  m,
                                  isSelf,
                                );
                              },
                              onTouchStart: (e: TouchEvent) => {
                                const t = e.touches[0];
                                msgLongPressTimerRef.current =
                                  window.setTimeout(() => {
                                    msgLongPressTimerRef.current = null;
                                    openMessageMenuAt(
                                      t.clientX,
                                      t.clientY,
                                      m,
                                      isSelf,
                                    );
                                  }, 520);
                              },
                              onTouchMove: () => {
                                if (msgLongPressTimerRef.current != null) {
                                  window.clearTimeout(
                                    msgLongPressTimerRef.current,
                                  );
                                  msgLongPressTimerRef.current = null;
                                }
                              },
                              onTouchEnd: () => {
                                if (msgLongPressTimerRef.current != null) {
                                  window.clearTimeout(
                                    msgLongPressTimerRef.current,
                                  );
                                  msgLongPressTimerRef.current = null;
                                }
                              },
                              onTouchCancel: () => {
                                if (msgLongPressTimerRef.current != null) {
                                  window.clearTimeout(
                                    msgLongPressTimerRef.current,
                                  );
                                  msgLongPressTimerRef.current = null;
                                }
                              },
                            }
                          : {})}
                      >
                        <div className="message-bubble">
                          <div className="message-line">
                            {quote ? (
                              <div className="message-reply">
                                <div
                                  className="message-reply-accent"
                                  aria-hidden
                                />
                                <div className="message-reply-main">
                                  <span className="message-reply-author">
                                    {quote.author}
                                  </span>
                                  <span className="message-reply-text">
                                    {quote.snippet}
                                  </span>
                                </div>
                              </div>
                            ) : null}
                            <div
                              className={
                                "message-text-row" +
                                (metaWide ? " message-text-row--meta-wide" : "") +
                                (m.image ? " message-text-row--has-image" : "")
                              }
                            >
                              {m.image ? (
                                <button
                                  type="button"
                                  className="message-image-link"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPhotoViewerUrl(m.image!);
                                  }}
                                  aria-label="Открыть фото"
                                >
                                  <img
                                    src={m.image}
                                    alt=""
                                    className="message-image"
                                    draggable={false}
                                  />
                                </button>
                              ) : null}
                              {(m.text ?? "").trim() ? (
                                <div className="message-text">{m.text}</div>
                              ) : null}
                              <div className="message-footer">
                              <time dateTime={iso}>
                                {formatMsgTime(m.createdAt)}
                              </time>
                              {m.editedAt ? (
                                <span className="message-edited-flag">
                                  изм.
                                </span>
                              ) : null}
                              {statusPending ? (
                                <span
                                  className="message-send-loader"
                                  role="status"
                                  aria-live="polite"
                                  aria-label="Отправка сообщения"
                                />
                              ) : receipt === "read" ? (
                                <span
                                  className="message-status message-status--read"
                                  aria-label="Прочитано"
                                >
                                  ✓✓
                                </span>
                              ) : metaWide ? (
                                <span
                                  className="message-status message-status--delivered"
                                  aria-label={
                                    receipt === "delivered"
                                      ? "Доставлено"
                                      : "Отправлено"
                                  }
                                >
                                  ✓
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="composer" role="group" aria-label="Новое сообщение">
              {composerError ? (
                <div className="composer-error" role="alert">
                  {composerError}
                </div>
              ) : null}
              {attachmentError ? (
                <div className="composer-error" role="alert">
                  {attachmentError}
                </div>
              ) : null}
              {activeChatId !== "assistant" && editingMessage ? (
                <div className="composer-banner composer-banner--edit">
                  <span className="composer-banner__label">Редактирование</span>
                  <span className="composer-banner__snippet">
                    {(editingMessage.text ?? "").trim()
                      ? editingMessage.text.length > 72
                        ? `${editingMessage.text.slice(0, 72)}…`
                        : editingMessage.text
                      : editingMessage.image
                        ? "Фото"
                        : ""}
                  </span>
                  <button
                    type="button"
                    className="composer-banner__close"
                    aria-label="Отменить редактирование"
                    onClick={() => {
                      setEditingMessage(null);
                      syncComposerRef("");
                    }}
                  >
                    ✕
                  </button>
                </div>
              ) : null}
              {activeChatId !== "assistant" && replyingTo && !editingMessage ? (
                <div className="composer-banner composer-banner--reply">
                  <span className="composer-banner__label">Ответ</span>
                  <span className="composer-banner__snippet">
                    {(replyingTo.text ?? "").trim()
                      ? replyingTo.text.length > 72
                        ? `${replyingTo.text.slice(0, 72)}…`
                        : replyingTo.text
                      : replyingTo.image
                        ? "Фото"
                        : ""}
                  </span>
                  <button
                    type="button"
                    className="composer-banner__close"
                    aria-label="Отменить ответ"
                    onClick={() => {
                      setReplyingTo(null);
                      clearComposerError();
                    }}
                  >
                    ✕
                  </button>
                </div>
              ) : null}
              {activeChatId !== "assistant" && pendingChatImage && !editingMessage ? (
                <div className="composer-banner composer-banner--photo">
                  <img
                    src={pendingChatImage}
                    alt=""
                    className="composer-banner__thumb"
                  />
                  <div className="composer-banner__photo-meta">
                    <span className="composer-banner__label">Фото</span>
                    <span className="composer-banner__hint">
                      Добавьте подпись или отправьте как есть
                    </span>
                  </div>
                  <button
                    type="button"
                    className="composer-banner__close"
                    aria-label="Убрать фото"
                    onClick={() => {
                      updatePendingChatImage(null);
                      setAttachmentError(null);
                    }}
                  >
                    ✕
                  </button>
                </div>
              ) : null}
              <div className="composer-row">
                {activeChatId !== "assistant" ? (
                  <>
                    <input
                      ref={chatAttachmentInputRef}
                      type="file"
                      className="composer-attachment-input"
                      accept="image/*"
                      tabIndex={-1}
                      aria-hidden
                      onChange={onChatAttachmentChange}
                    />
                    <button
                      type="button"
                      className="composer-attach-btn"
                      aria-label="Прикрепить фото"
                      title="Фото или скриншот"
                      onClick={openChatAttachmentPicker}
                    >
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M21.44 11.05 12.25 20.24a5.98 5.98 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                    </button>
                  </>
                ) : null}
                <div className="composer-input-wrap">
                  <ComposerField
                    id="composer-message-input"
                    value={composerDraft}
                    onChange={syncComposerRef}
                    onSend={submitDialogMessage}
                    placeholder="Сообщение в Nodum..."
                    useTextarea={wideDesktopLayout}
                    onPasteImageFile={
                      activeChatId !== "assistant"
                        ? onComposerPasteImage
                        : undefined
                    }
                    onFocus={() => {
                      clearComposerError();
                      if (wideDesktopLayout) return;
                      const tick = () => {
                        scrollFeedToBottom({ smooth: true });
                      };
                      tick();
                      requestAnimationFrame(tick);
                      /* После применения visualViewport (клавиатура / панель iOS) — ещё раз вниз ленты */
                      window.addEventListener("nodum-vv-changed", tick, {
                        once: true,
                      });
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="composer-send btn-send"
                  aria-label="Отправить"
                  tabIndex={-1}
                  onClick={sendDefault}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openSendActions();
                  }}
                  onTouchStart={startSendLongPress}
                  onTouchEnd={cancelSendLongPress}
                  onTouchCancel={cancelSendLongPress}
                >
                  ➤
                </button>
                {sendActionsOpen ? (
                  <div className="send-actions-popover" role="dialog" aria-label="Расширенная отправка">
                    <div
                      className={
                        "send-actions-slider" +
                        (sendActionsPanel === "schedule" ? " send-actions-slider--schedule" : "")
                      }
                    >
                      <div className="send-actions-page send-actions-page--menu">
                        <button
                          type="button"
                          className="send-actions-item"
                          onClick={sendSilent}
                        >
                          Отправить без уведомления
                        </button>
                        <button
                          type="button"
                          className="send-actions-item"
                          onClick={() => setSendActionsPanel("schedule")}
                        >
                          Отправить позже
                        </button>
                        <button
                          type="button"
                          className="send-actions-item"
                          onClick={sendOnce}
                        >
                          Одноразовое (удалить через 5с после прочтения)
                        </button>
                        <button
                          type="button"
                          className="send-actions-close"
                          onClick={closeSendActions}
                        >
                          Закрыть
                        </button>
                      </div>
                      <div className="send-actions-page send-actions-page--schedule">
                        <button
                          type="button"
                          className="send-actions-item"
                          onClick={() => setSendActionsPanel("menu")}
                        >
                          ← Назад
                        </button>
                        <div className="send-actions-item send-actions-item--schedule">
                          <input
                            className="send-actions-datetime"
                            type="datetime-local"
                            value={scheduledAt}
                            onChange={(e) => setScheduledAt(e.target.value)}
                          />
                          <button
                            type="button"
                            className="send-actions-apply"
                            onClick={sendScheduled}
                          >
                            Подтвердить отправку
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {isAuthOpen && (
            <div className="auth-overlay">
              <div className="auth-container">
                <div className="auth-brand">
                  <div className="auth-logo">
                    <svg width="64" height="64" viewBox="0 0 36 36" fill="none">
                      <defs>
                        <linearGradient
                          id="auth-n"
                          x1="6"
                          y1="4"
                          x2="28"
                          y2="30"
                        >
                          <stop stopColor="#7d8fb0" />
                          <stop offset="1" stopColor="#3d4d66" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M8 28V8L28 28V8"
                        stroke="url(#auth-n)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <circle
                        cx="28"
                        cy="8"
                        r="3.5"
                        fill="#34d399"
                        opacity="0.95"
                      />
                      <circle cx="28" cy="8" r="1.25" fill="#ecfdf5" />
                    </svg>
                  </div>
                  <h1 className="auth-title">Nodum</h1>
                  <p className="auth-subtitle">Мессенджер нового поколения</p>
                </div>

                {authStep === "email" ? (
                  <>
                    <AuthForm
                      onSubmit={handleAuthEmailSubmit}
                      isLoading={authLoading}
                    />
                    {authError ? (
                      <div className="auth-error">{authError}</div>
                    ) : null}
                  </>
                ) : authStep === "verify" ? (
                  <>
                    <button
                      type="button"
                      className="auth-btn auth-btn--secondary"
                      style={{ marginBottom: 12, width: "100%" }}
                      onClick={() => {
                        clearPendingProfileEmail();
                        setAuthEmail("");
                        setAuthVerifyCode("");
                        setAuthRegistrationNeedsCode(false);
                        setAuthStep("email");
                        setAuthError("");
                      }}
                    >
                      ← Другой адрес
                    </button>
                    <EmailVerifyForm
                      email={authEmail}
                      flow="login"
                      onSubmit={handleVerifyCodeSubmit}
                      onResend={handleResendVerificationCode}
                      isLoading={authLoading}
                    />
                    {authError ? (
                      <div className="auth-error" style={{ marginTop: 12 }}>
                        {authError}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="auth-btn auth-btn--secondary"
                      style={{ marginBottom: 12, width: "100%" }}
                      onClick={() => {
                        clearPendingProfileEmail();
                        setAuthEmail("");
                        setAuthVerifyCode("");
                        setAuthRegistrationNeedsCode(false);
                        setAuthStep("email");
                        setAuthError("");
                      }}
                    >
                      ← Другой адрес
                    </button>
                    <ProfileForm
                      email={authEmail}
                      onSubmit={handleProfileRegister}
                      isLoading={authLoading}
                      serverError={authError}
                      requireVerificationCode={authRegistrationNeedsCode}
                      onResendVerificationCode={handleResendVerificationCode}
                    />
                  </>
                )}
              </div>
            </div>
          )}
          <ChatContextMenu
            open={chatMenu != null}
            anchorX={chatMenu?.x ?? 0}
            anchorY={chatMenu?.y ?? 0}
            target={
              chatMenu
                ? { peerId: chatMenu.peerId, label: chatMenu.label }
                : null
            }
            onClose={closeChatMenu}
            folders={rail.folders}
            currentFolderId={
              chatMenu
                ? (rail.folders.find((f) =>
                    f.peerIds.includes(chatMenu.peerId),
                  )?.id ?? "")
                : ""
            }
            isPinned={
              chatMenu ? rail.pinnedPeerIds.includes(chatMenu.peerId) : false
            }
            isStarred={
              chatMenu ? rail.starredPeerIds.includes(chatMenu.peerId) : false
            }
            isArchived={
              chatMenu ? rail.archivedPeerIds.includes(chatMenu.peerId) : false
            }
            isMuted={
              chatMenu
                ? rail.mutedPeerIds.includes(chatMenu.peerId) ||
                  rail.archivedPeerIds.includes(chatMenu.peerId)
                : false
            }
            onTogglePin={() => {
              if (chatMenu) rail.togglePinPeer(chatMenu.peerId);
            }}
            onToggleStar={() => {
              if (chatMenu) rail.toggleStarPeer(chatMenu.peerId);
            }}
            onToggleMute={() => {
              if (!chatMenu) return;
              const id = chatMenu.peerId;
              if (rail.archivedPeerIds.includes(id)) {
                rail.toggleArchivePeer(id);
                return;
              }
              rail.toggleMutePeer(id);
            }}
            onToggleArchive={() => {
              if (chatMenu) rail.toggleArchivePeer(chatMenu.peerId);
            }}
            onSetFolder={(folderId) => {
              if (chatMenu) rail.setPeerFolder(chatMenu.peerId, folderId);
            }}
            onCreateFolder={handleMenuCreateFolder}
            onDownload={handleMenuDownload}
            onRequestDeleteConversation={(target) => {
              setDeleteChatFlow({
                peerId: target.peerId,
                label: target.label,
                step: "choose",
              });
            }}
          />
          {deleteChatFlow ? (
            <div
              className="delete-chat-dialog-overlay"
              role="presentation"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && !deleteChatBusy) {
                  setDeleteChatFlow(null);
                }
              }}
            >
              <div
                className="delete-chat-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-chat-dialog-title"
                onMouseDown={(e) => e.stopPropagation()}
              >
                {deleteChatFlow.step === "choose" ? (
                  <>
                    <h2 id="delete-chat-dialog-title" className="delete-chat-dialog__title">
                      Удалить диалог
                    </h2>
                    <p className="delete-chat-dialog__text">
                      «{deleteChatFlow.label}». «Удалить у себя» — только на этом
                      устройстве; у собеседника на сервере сообщения останутся.
                    </p>
                    <div className="delete-chat-dialog__actions">
                      <button
                        type="button"
                        className="delete-chat-dialog__btn delete-chat-dialog__btn--secondary"
                        onClick={() => setDeleteChatFlow(null)}
                        disabled={deleteChatBusy}
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        className="delete-chat-dialog__btn"
                        onClick={() =>
                          applyDeleteChatForMe(deleteChatFlow.peerId)
                        }
                        disabled={deleteChatBusy}
                      >
                        Удалить у себя
                      </button>
                      {deleteChatFlow.peerId !== "assistant" ? (
                        <button
                          type="button"
                          className="delete-chat-dialog__btn delete-chat-dialog__btn--danger"
                          onClick={() =>
                            setDeleteChatFlow((prev) =>
                              prev ? { ...prev, step: "confirm_all" } : prev,
                            )
                          }
                          disabled={deleteChatBusy}
                        >
                          Удалить у всех
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 id="delete-chat-dialog-title" className="delete-chat-dialog__title">
                      Удалить у всех
                    </h2>
                    <p className="delete-chat-dialog__text delete-chat-dialog__text--warning">
                      Чат будет полностью удалён с сервера для вас и для
                      собеседника. Восстановить переписку будет невозможно.
                    </p>
                    <div className="delete-chat-dialog__actions">
                      <button
                        type="button"
                        className="delete-chat-dialog__btn delete-chat-dialog__btn--secondary"
                        onClick={() =>
                          setDeleteChatFlow((prev) =>
                            prev ? { ...prev, step: "choose" } : prev,
                          )
                        }
                        disabled={deleteChatBusy}
                      >
                        Назад
                      </button>
                      <button
                        type="button"
                        className="delete-chat-dialog__btn delete-chat-dialog__btn--danger"
                        onClick={() => void runDeleteForEveryone()}
                        disabled={deleteChatBusy}
                      >
                        {deleteChatBusy ? "Удаление…" : "Удалить навсегда"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : null}
          <UserProfileModal
            user={selectedProfileUser}
            onClose={() => setSelectedProfileUser(null)}
            isSelf={
              !!(
                currentUser &&
                selectedProfileUser &&
                sameUserId(selectedProfileUser.id, currentUser.id)
              )
            }
            onLogout={handleProfileLogout}
            onTagCopied={showTagCopied}
            onBioSaved={(u) => {
              setCurrentUser(u);
              const tok = getAccessToken();
              if (tok) saveSession({ user: u, accessToken: tok });
            }}
            onFriendRelationChanged={loadFriendsMeta}
            onFriendActionToast={showFriendActionToast}
            notificationPrefs={notificationPrefs}
            onNotificationPrefsChange={setNotificationPrefs}
          />
          {msgMenu && currentUser
            ? createPortal(
                <div
                  ref={msgMenuRef}
                  className="message-ctx-menu"
                  style={{ left: msgMenu.x, top: msgMenu.y }}
                  role="menu"
                  aria-label="Действия с сообщением"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="message-ctx-menu__item"
                    role="menuitem"
                    onClick={() => {
                      setReplyingTo(msgMenu.message);
                      setEditingMessage(null);
                      clearComposerError();
                      setMsgMenu(null);
                      window.setTimeout(() => {
                        document.getElementById("composer-message-input")?.focus();
                      }, 0);
                    }}
                  >
                    <span className="message-ctx-menu__ico" aria-hidden>
                      ↩
                    </span>
                    Ответить
                  </button>
                  {msgMenu.isOwn ? (
                    <>
                      <button
                        type="button"
                        className="message-ctx-menu__item"
                        role="menuitem"
                        onClick={() => {
                          setEditingMessage(msgMenu.message);
                          setReplyingTo(null);
                          clearComposerError();
                          syncComposerRef(msgMenu.message.text);
                          setMsgMenu(null);
                          window.setTimeout(() => {
                            document
                              .getElementById("composer-message-input")
                              ?.focus();
                          }, 0);
                        }}
                      >
                        <span className="message-ctx-menu__ico" aria-hidden>
                          ✎
                        </span>
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="message-ctx-menu__item message-ctx-menu__item--danger"
                        role="menuitem"
                        onClick={() => {
                          void deleteMessage(msgMenu.message.id);
                          setMsgMenu(null);
                        }}
                      >
                        <span className="message-ctx-menu__ico" aria-hidden>
                          🗑
                        </span>
                        Удалить
                      </button>
                    </>
                  ) : null}
                </div>,
                document.body,
              )
            : null}
          {photoViewerUrl
            ? createPortal(
                <div
                  className="message-photo-lightbox"
                  role="dialog"
                  aria-modal
                  aria-label="Просмотр фото"
                  tabIndex={-1}
                  onClick={() => setPhotoViewerUrl(null)}
                >
                  <img
                    src={photoViewerUrl}
                    alt=""
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>,
                document.body,
              )
            : null}
        </main>
      </div>
    </>
  );
}

export default App;
