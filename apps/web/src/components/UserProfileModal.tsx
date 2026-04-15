import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { processAvatarFile } from '../utils/avatarImage';
import type { PublicUser } from './UserSearch';
import { apiFetch } from '../api/client';
import type { User } from '../types';
import type { NotificationPrefs } from '../notificationPrefs';
import { NOTIFICATION_SOUNDS, notificationVolumeToGain } from '../notificationPrefs';
import { playNotificationSound } from '../utils/notificationSound';
import {
  USERNAME_REGEX,
  USERNAME_STRIP_PATTERN,
  isValidUsername,
  usernameKey,
  PROFILE_THEME_IDS,
  PROFILE_THEME_LABELS,
  normalizeProfileTheme,
  type ProfileThemeId,
} from '@messenger/shared';

/** Тег для экрана и буфера: регистр как у пользователя в данных (не нормализуем). */
function tagForClipboard(username: string): string {
  const u = username.trim();
  if (!u) return '@';
  return u.startsWith('@') ? u : `@${u}`;
}

function PencilIcon() {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

/** Сообщение об ошибке из ответа API (в т.ч. стандартный 404 Fastify). */
function apiFailureText(status: number, j: unknown, fallback: string): string {
  const o = j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
  const err = typeof o.error === 'string' ? o.error : '';
  const msg = typeof o.message === 'string' ? o.message : '';
  if (status === 404) {
    if (err === 'Not Found' || /Route .+ not found/i.test(msg)) {
      return 'На сервере не подключён маршрут друзей. Обновите и перезапустите API.';
    }
    if (err === 'User not found') {
      return 'Пользователь не найден.';
    }
  }
  if (err) return err;
  if (msg) return msg;
  return fallback;
}

type FriendUiStatus = 'none' | 'friends' | 'outgoing' | 'incoming';

type Props = {
  user: PublicUser | null;
  onClose: () => void;
  isSelf?: boolean;
  onLogout?: () => void;
  onTagCopied?: () => void;
  /** После PATCH био — обновить сессию в App. */
  onBioSaved?: (user: User) => void;
  /** После заявки / принятия / отмены дружбы — обновить список друзей и бейджи. */
  onFriendRelationChanged?: () => void;
  /** Успешная заявка / взаимная дружба / принятие — показать тост в App. */
  onFriendActionToast?: (
    scene: "request_sent" | "mutual" | "accepted",
  ) => void;
  notificationPrefs?: NotificationPrefs;
  onNotificationPrefsChange?: (prefs: NotificationPrefs) => void;
};

type AvatarPending =
  | { kind: "none" }
  | { kind: "dataUrl"; value: string }
  | { kind: "clear" };

type SaveUiState = "idle" | "saving" | "saved";

export function UserProfileModal({
  user,
  onClose,
  isSelf = false,
  onLogout,
  onTagCopied,
  onBioSaved,
  onFriendRelationChanged,
  onFriendActionToast,
  notificationPrefs,
  onNotificationPrefsChange,
}: Props) {
  const [bioDraft, setBioDraft] = useState('');
  const [saveUi, setSaveUi] = useState<SaveUiState>('idle');
  const [bioSaveError, setBioSaveError] = useState<string | null>(null);
  const [editName, setEditName] = useState(false);
  const [editUsername, setEditUsername] = useState(false);
  const [firstNameDraft, setFirstNameDraft] = useState('');
  const [lastNameDraft, setLastNameDraft] = useState('');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [usernameTakenError, setUsernameTakenError] = useState<string | null>(
    null,
  );
  const [themeDraft, setThemeDraft] = useState<ProfileThemeId>('nodum');
  const [peerProfileTheme, setPeerProfileTheme] = useState<
    ProfileThemeId | undefined
  >(undefined);
  const [avatarPending, setAvatarPending] = useState<AvatarPending>({ kind: 'none' });
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [soundMenuPos, setSoundMenuPos] = useState<{ x: number; y: number } | null>(null);
  const soundMenuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const soundMenuOpenedAtRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedUiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [peerBio, setPeerBio] = useState<string | undefined>(undefined);
  const [friendStatus, setFriendStatus] = useState<FriendUiStatus | 'loading'>('loading');
  const [peerLoading, setPeerLoading] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [peerError, setPeerError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (savedUiTimerRef.current != null) {
        window.clearTimeout(savedUiTimerRef.current);
        savedUiTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setSaveUi('idle');
  }, [user?.id]);

  useEffect(() => {
    if (!user || !isSelf) return;
    setFirstNameDraft(user.firstName);
    setLastNameDraft(user.lastName ?? '');
    setUsernameDraft(user.username);
    setThemeDraft(normalizeProfileTheme(user.profileTheme));
  }, [user, isSelf]);

  useEffect(() => {
    if (!isSelf) {
      setEditName(false);
      setEditUsername(false);
      setUsernameTakenError(null);
    }
  }, [isSelf]);

  useEffect(() => {
    if (!isSelf || !editUsername || !user) {
      setUsernameTakenError(null);
      return;
    }
    const t = usernameDraft.trim();
    if (!USERNAME_REGEX.test(t)) {
      setUsernameTakenError(null);
      return;
    }
    if (usernameKey(t) === usernameKey(user.username)) {
      setUsernameTakenError(null);
      return;
    }
    const lookupKey = usernameKey(t);
    const timer = window.setTimeout(() => {
      void (async () => {
        const r = await apiFetch(
          `/api/v1/auth/check-username?username=${encodeURIComponent(lookupKey)}&exceptUserId=${encodeURIComponent(user.id)}`,
        );
        const j = (await r.json().catch(() => ({}))) as {
          available?: boolean;
        };
        if (!r.ok) return;
        setUsernameTakenError(
          j.available === false ? 'Этот логин уже занят' : null,
        );
      })();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [usernameDraft, editUsername, isSelf, user]);

  useEffect(() => {
    if (!user) return;
    if (isSelf) {
      setBioDraft(user.bio ?? '');
      setAvatarPending({ kind: 'none' });
      setAvatarError(null);
      setBioSaveError(null);
      return;
    }
    let cancelled = false;
    setPeerLoading(true);
    setPeerError(null);
    setPeerProfileTheme(undefined);
    setFriendStatus('loading');
    (async () => {
      try {
        const [pr, st] = await Promise.all([
          apiFetch(`/api/v1/user/profile?id=${encodeURIComponent(user.id)}`),
          apiFetch(`/api/v1/friends/status?peerId=${encodeURIComponent(user.id)}`),
        ]);
        const pj = pr.ok
          ? ((await pr.json()) as { bio?: string; profileTheme?: string })
          : {};
        const sj = st.ok ? ((await st.json()) as { status: FriendUiStatus }) : { status: 'none' as const };
        if (cancelled) return;
        setPeerBio(pj.bio);
        setPeerProfileTheme(normalizeProfileTheme(pj.profileTheme));
        setFriendStatus(sj.status === 'none' ? 'none' : sj.status);
      } catch {
        if (!cancelled) setPeerError('Не удалось загрузить профиль');
      } finally {
        if (!cancelled) setPeerLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isSelf]);

  const handleCopyTag = useCallback(async () => {
    if (!user) return;
    const raw = (isSelf ? usernameDraft : user.username) ?? '';
    try {
      await navigator.clipboard.writeText(tagForClipboard(raw));
      onTagCopied?.();
    } catch {
      /* ignore */
    }
  }, [isSelf, onTagCopied, user, usernameDraft]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  const handleLogout = useCallback(() => {
    onLogout?.();
    onClose();
  }, [onClose, onLogout]);

  const patchNotificationPrefs = useCallback(
    (patch: Partial<NotificationPrefs>) => {
      if (!notificationPrefs || !onNotificationPrefsChange) return;
      onNotificationPrefsChange({ ...notificationPrefs, ...patch });
    },
    [notificationPrefs, onNotificationPrefsChange],
  );

  const handlePreviewNotificationSound = useCallback(() => {
    if (!notificationPrefs) return;
    const vol = notificationPrefs.notificationVolume;
    if (vol === 0) return;
    playNotificationSound(
      notificationPrefs.soundId,
      notificationVolumeToGain(vol),
    );
  }, [notificationPrefs]);

  const openSoundMenuAt = useCallback((clientX: number, clientY: number) => {
    const mw = 260;
    const mh = 340;
    const pad = 8;
    const left = Math.max(pad, Math.min(clientX, window.innerWidth - mw - pad));
    const top = Math.max(pad, Math.min(clientY, window.innerHeight - mh - pad));
    soundMenuOpenedAtRef.current = Date.now();
    setSoundMenuPos({ x: left, y: top });
  }, []);

  useEffect(() => {
    if (!soundMenuPos) return;
    const onPointerDown = (e: PointerEvent) => {
      if (Date.now() - soundMenuOpenedAtRef.current < 350) return;
      const el = soundMenuRef.current;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      setSoundMenuPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSoundMenuPos(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [soundMenuPos]);

  const handleSaveBio = useCallback(async () => {
    setBioSaveError(null);
    setSaveUi('saving');
    try {
      const payload: Record<string, unknown> = { bio: bioDraft.trim() };
      if (isSelf && user) {
        /* Тема уходит в каждом сохранении профиля вместе с именем и логином. */
        payload.profileTheme = normalizeProfileTheme(themeDraft);
        const fn = firstNameDraft.trim();
        if (!fn) {
          setSaveUi('idle');
          setBioSaveError('Укажите имя');
          return;
        }
        const un = usernameDraft.trim();
        if (!isValidUsername(un)) {
          setSaveUi('idle');
          setBioSaveError(
            'Логин: 5–32 символа, латиница (A–Z, a–z), цифры и знаки . _ -',
          );
          return;
        }
        if (usernameTakenError) {
          setSaveUi('idle');
          setBioSaveError(usernameTakenError);
          return;
        }
        if (usernameKey(un) !== usernameKey(user.username)) {
          const cr = await apiFetch(
            `/api/v1/auth/check-username?username=${encodeURIComponent(usernameKey(un))}&exceptUserId=${encodeURIComponent(user.id)}`,
          );
          const cj = (await cr.json().catch(() => ({}))) as {
            available?: boolean;
            error?: string;
          };
          if (!cr.ok) {
            setSaveUi('idle');
            setBioSaveError(
              typeof cj.error === 'string'
                ? cj.error
                : 'Не удалось проверить логин',
            );
            return;
          }
          if (cj.available === false) {
            setSaveUi('idle');
            setBioSaveError('Этот логин уже занят');
            return;
          }
        }
        payload.firstName = fn;
        payload.lastName = lastNameDraft.trim();
        payload.username = un;
      }
      if (avatarPending.kind === 'dataUrl') {
        payload.avatar = avatarPending.value;
      } else if (avatarPending.kind === 'clear') {
        payload.avatar = null;
      }
      const r = await apiFetch('/api/v1/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = (await r.json().catch(() => ({}))) as {
        error?: string;
        id?: string;
      };
      if (!r.ok) {
        setSaveUi('idle');
        setBioSaveError(
          typeof j.error === 'string' ? j.error : 'Не удалось сохранить профиль',
        );
        return;
      }
      const u = j as User;
      if (u.id) {
        onBioSaved?.(u);
        setAvatarPending({ kind: 'none' });
        setEditName(false);
        setEditUsername(false);
        setSaveUi('saved');
        if (savedUiTimerRef.current != null) {
          window.clearTimeout(savedUiTimerRef.current);
        }
        savedUiTimerRef.current = window.setTimeout(() => {
          savedUiTimerRef.current = null;
          setSaveUi('idle');
        }, 2200);
      } else {
        setSaveUi('idle');
        setBioSaveError('Некорректный ответ сервера');
      }
    } catch {
      setSaveUi('idle');
      setBioSaveError('Сеть недоступна');
    }
  }, [
    avatarPending,
    bioDraft,
    firstNameDraft,
    isSelf,
    lastNameDraft,
    onBioSaved,
    user,
    usernameDraft,
    usernameTakenError,
    themeDraft,
  ]);

  const handleAvatarFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setAvatarError(null);
      try {
        const dataUrl = await processAvatarFile(file);
        setAvatarPending({ kind: 'dataUrl', value: dataUrl });
      } catch (err) {
        setAvatarError(err instanceof Error ? err.message : 'Ошибка файла');
      }
    },
    [],
  );

  const handleClearAvatar = useCallback(() => {
    setAvatarError(null);
    setAvatarPending({ kind: 'clear' });
  }, []);

  const runFriendAction = useCallback(
    async (kind: 'request' | 'accept' | 'cancel') => {
      if (!user) return;
      setFriendBusy(true);
      setPeerError(null);
      try {
        const path =
          kind === 'request'
            ? '/api/v1/friends/request'
            : kind === 'accept'
              ? '/api/v1/friends/accept'
              : '/api/v1/friends/cancel';
        const r = await apiFetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ peerId: user.id }),
        });
        const j = (await r.json().catch(() => ({}))) as {
          status?: FriendUiStatus;
          error?: string;
        };
        if (!r.ok) {
          setPeerError(apiFailureText(r.status, j, 'Ошибка'));
          return;
        }
        if (typeof j.status === 'string') {
          const next = j.status === 'none' ? 'none' : j.status;
          setFriendStatus(next);
          if (kind === 'request') {
            if (next === 'friends') onFriendActionToast?.('mutual');
            else if (next === 'outgoing') onFriendActionToast?.('request_sent');
          } else if (kind === 'accept' && next === 'friends') {
            onFriendActionToast?.('accepted');
          }
        }
        onFriendRelationChanged?.();
      } catch {
        setPeerError('Сеть недоступна');
      } finally {
        setFriendBusy(false);
      }
    },
    [onFriendActionToast, onFriendRelationChanged, user],
  );

  const confirmRemoveFriend = useCallback(() => {
    if (!window.confirm('Удалить пользователя из друзей?')) return;
    void runFriendAction('cancel');
  }, [runFriendAction]);

  /** До любого `return null` — иначе нарушается порядок хуков при появлении `user`. */
  const displayProfileTheme = useMemo((): ProfileThemeId => {
    if (!user) return 'nodum';
    if (isSelf) return normalizeProfileTheme(themeDraft);
    return normalizeProfileTheme(peerProfileTheme ?? user.profileTheme);
  }, [user, isSelf, themeDraft, peerProfileTheme]);

  if (!user) return null;

  const tagText = tagForClipboard(
    isSelf ? usernameDraft : (user.username ?? ''),
  );
  const displayName = isSelf
    ? `${firstNameDraft} ${lastNameDraft}`.trim() || usernameDraft
    : `${user.firstName} ${user.lastName ?? ''}`.trim();
  const bioDisplay = isSelf ? bioDraft : peerBio;
  const usernameFormatError =
    isSelf &&
    editUsername &&
    usernameDraft.trim().length > 0 &&
    !USERNAME_REGEX.test(usernameDraft.trim())
      ? 'Логин: 5–32 символа, латиница (A–Z, a–z), цифры и знаки . _ -'
      : null;

  const avatarSrc =
    avatarPending.kind === 'dataUrl'
      ? avatarPending.value
      : avatarPending.kind === 'clear'
        ? undefined
        : user.avatar;

  const saveButtonLabel =
    saveUi === 'saving'
      ? 'Сохранение…'
      : saveUi === 'saved'
        ? 'Сохранено!'
        : 'Сохранить изменения';

  const modalTree = (
    <div
      className="user-profile-backdrop"
      onClick={handleBackdropClick}
      role="presentation"
    >
      <div
        className={
          'user-profile-modal user-profile-modal--theme-' + displayProfileTheme
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby={isSelf && editName ? undefined : 'user-profile-name'}
        aria-label={isSelf && editName ? 'Профиль' : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="user-profile-close"
          onClick={onClose}
          aria-label="Закрыть"
        >
          ✕
        </button>

        <div className="user-profile-header">
          <div
            className={
              'user-profile-avatar-wrap' + (isSelf ? ' user-profile-avatar-wrap--editable' : '')
            }
          >
            <div className="user-profile-avatar-stack">
              {isSelf ? (
                <input
                  ref={fileInputRef}
                  type="file"
                  className="user-profile-avatar-input"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  aria-hidden
                  tabIndex={-1}
                  onChange={handleAvatarFile}
                />
              ) : null}
              <div
                className="user-profile-avatar"
                onClick={isSelf ? () => fileInputRef.current?.click() : undefined}
                onKeyDown={
                  isSelf
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }
                    : undefined
                }
                role={isSelf ? "button" : undefined}
                tabIndex={isSelf ? 0 : undefined}
                aria-label={isSelf ? "Загрузить фотографию профиля" : undefined}
              >
                {avatarSrc ? (
                  <img src={avatarSrc} alt="" />
                ) : (
                  <span aria-hidden="true">
                    {(isSelf ? firstNameDraft : user.firstName)
                      .charAt(0)
                      .toUpperCase() || '?'}
                  </span>
                )}
              </div>
              {isSelf ? (
                <button
                  type="button"
                  className="user-profile-avatar-fab"
                  aria-label="Загрузить фотографию"
                  title="Загрузить фотографию"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg
                    width={18}
                    height={18}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.85}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
              ) : null}
            </div>
            {isSelf && avatarSrc ? (
              <button
                type="button"
                className="user-profile-avatar-remove"
                onClick={handleClearAvatar}
              >
                Удалить фото
              </button>
            ) : null}
          </div>
          {isSelf && avatarError ? (
            <p className="user-profile-avatar-error" role="alert">
              {avatarError}
            </p>
          ) : null}
        </div>

        <div className="user-profile-content">
          {isSelf ? (
            editName ? (
              <div className="user-profile-name-edit">
                <label htmlFor="user-profile-fn">
                  Имя
                  <input
                    id="user-profile-fn"
                    type="text"
                    value={firstNameDraft}
                    onChange={(e) => setFirstNameDraft(e.target.value)}
                    disabled={saveUi === 'saving'}
                    maxLength={80}
                    autoComplete="given-name"
                  />
                </label>
                <label htmlFor="user-profile-ln">
                  Фамилия (необязательно)
                  <input
                    id="user-profile-ln"
                    type="text"
                    value={lastNameDraft}
                    onChange={(e) => setLastNameDraft(e.target.value)}
                    disabled={saveUi === 'saving'}
                    maxLength={80}
                    autoComplete="family-name"
                  />
                </label>
              </div>
            ) : (
              <div className="user-profile-name-row">
                <h2 id="user-profile-name" className="user-profile-name">
                  {displayName || user.username}
                </h2>
                <button
                  type="button"
                  className="user-profile-icon-btn"
                  aria-label="Изменить имя"
                  title="Изменить имя"
                  onClick={() => setEditName(true)}
                >
                  <PencilIcon />
                </button>
              </div>
            )
          ) : (
            <h2 id="user-profile-name" className="user-profile-name">
              {displayName || user.username}
            </h2>
          )}

          {isSelf ? (
            editUsername ? (
              <div className="user-profile-username-row">
                <div className="user-profile-username-field">
                  <span className="user-profile-username-prefix" aria-hidden>
                    @
                  </span>
                  <input
                    id="user-profile-login"
                    className="user-profile-username-input"
                    value={usernameDraft}
                    onChange={(e) =>
                      setUsernameDraft(
                        e.target.value.replace(USERNAME_STRIP_PATTERN, ''),
                      )
                    }
                    disabled={saveUi === 'saving'}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={32}
                    aria-invalid={!!(usernameFormatError || usernameTakenError)}
                    aria-describedby="user-profile-login-hint"
                  />
                </div>
                <button
                  type="button"
                  className="user-profile-icon-btn"
                  aria-label="Закончить редактирование логина"
                  title="Готово"
                  onClick={() => setEditUsername(false)}
                >
                  <PencilIcon />
                </button>
                <p id="user-profile-login-hint" className="user-profile-username-hint">
                  5–32 символа: латиница (A–Z, a–z), цифры, точка, дефис и подчёркивание
                </p>
                {usernameFormatError || usernameTakenError ? (
                  <p className="user-profile-username-error" role="alert">
                    {usernameFormatError ?? usernameTakenError}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="user-profile-username-row">
                <button
                  type="button"
                  className="user-profile-username user-profile-username--in-row"
                  onClick={handleCopyTag}
                  title="Скопировать тег"
                  aria-label={`Скопировать ${tagText}`}
                >
                  {tagText}
                </button>
                <button
                  type="button"
                  className="user-profile-icon-btn"
                  aria-label="Изменить логин"
                  title="Изменить логин"
                  onClick={() => setEditUsername(true)}
                >
                  <PencilIcon />
                </button>
              </div>
            )
          ) : (
            <button
              type="button"
              className="user-profile-username"
              onClick={handleCopyTag}
              title="Скопировать тег"
              aria-label={`Скопировать ${tagText}`}
            >
              {tagText}
            </button>
          )}

          {isSelf ? (
            <>
              {notificationPrefs ? (
                <div className="user-profile-theme-block">
                  <div className="user-profile-bio-label user-profile-theme-block__title">
                    Уведомления
                  </div>
                  <div className="user-profile-notify-grid">
                    <div
                      className="user-profile-notify-volume-wrap"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openSoundMenuAt(e.clientX, e.clientY);
                      }}
                      onTouchStart={(e) => {
                        const t = e.touches[0];
                        longPressTimerRef.current = window.setTimeout(() => {
                          longPressTimerRef.current = null;
                          openSoundMenuAt(t.clientX, t.clientY);
                        }, 520);
                      }}
                      onTouchMove={() => {
                        if (longPressTimerRef.current != null) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                      onTouchEnd={() => {
                        if (longPressTimerRef.current != null) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                      onTouchCancel={() => {
                        if (longPressTimerRef.current != null) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                    >
                      <div className="user-profile-notify-volume-label-row">
                        <span>Звук уведомлений</span>
                        <span className="user-profile-notify-volume-value">
                          {notificationPrefs.notificationVolume === 0
                            ? 'Не беспокоить'
                            : `Громкость ${notificationPrefs.notificationVolume}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        className="user-profile-notify-volume-slider"
                        min={0}
                        max={100}
                        step={1}
                        value={notificationPrefs.notificationVolume}
                        onChange={(e) => {
                          let v = Number(e.target.value);
                          if (v > 0 && v < 10) v = 10;
                          patchNotificationPrefs({ notificationVolume: v });
                        }}
                        aria-valuetext={
                          notificationPrefs.notificationVolume === 0
                            ? 'Не беспокоить'
                            : `Громкость ${notificationPrefs.notificationVolume} процентов`
                        }
                      />
                      <p className="user-profile-notify-volume-hint">
                        Крайнее левое положение — без звука; правее — громкость 10–100%.
                        ПКМ или долгое нажатие — выбор мелодии и прослушивание.
                      </p>
                    </div>
                    <div className="user-profile-notify-popup-row">
                      <span id="user-profile-popup-label">Всплывающие уведомления</span>
                      <button
                        type="button"
                        id="user-profile-popup-switch"
                        role="switch"
                        aria-checked={notificationPrefs.popupEnabled}
                        aria-labelledby="user-profile-popup-label"
                        className={
                          'user-profile-notify-switch' +
                          (notificationPrefs.popupEnabled
                            ? ' user-profile-notify-switch--on'
                            : '')
                        }
                        onClick={() =>
                          patchNotificationPrefs({
                            popupEnabled: !notificationPrefs.popupEnabled,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="user-profile-theme-block">
                <div
                  className="user-profile-bio-label user-profile-theme-block__title"
                  id="user-profile-theme-label"
                >
                  Тема профиля
                </div>
                <p className="user-profile-theme-hint" id="user-profile-theme-hint">
                  Оформление карточки видно всем, кто откроет ваш профиль
                </p>
                <div
                  className="user-profile-theme-chips"
                  role="radiogroup"
                  aria-labelledby="user-profile-theme-label"
                  aria-describedby="user-profile-theme-hint"
                >
                  {PROFILE_THEME_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={themeDraft === id}
                      className={
                        'user-profile-theme-chip' +
                        (themeDraft === id
                          ? ' user-profile-theme-chip--active'
                          : '')
                      }
                      onClick={() => setThemeDraft(id)}
                      disabled={saveUi === 'saving'}
                    >
                      {PROFILE_THEME_LABELS[id]}
                    </button>
                  ))}
                </div>
              </div>
              <label className="user-profile-bio-label" htmlFor="user-profile-bio-self">
                О себе
              </label>
              <textarea
                id="user-profile-bio-self"
                className="user-profile-bio-input"
                rows={4}
                maxLength={500}
                placeholder="Коротко о себе — это увидят другие в профиле и при настройке приватности"
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                disabled={saveUi === 'saving'}
              />
              <div className="user-profile-bio-actions">
                <button
                  type="button"
                  className={
                    'user-profile-btn user-profile-btn--primary user-profile-btn--save' +
                    (saveUi === 'saved' ? ' user-profile-btn--save-succeeded' : '') +
                    (saveUi === 'saving' ? ' user-profile-btn--save-pending' : '')
                  }
                  onClick={() => void handleSaveBio()}
                  disabled={saveUi === 'saving'}
                >
                  {saveButtonLabel}
                </button>
                {bioSaveError ? (
                  <p className="user-profile-save-error" role="alert">
                    {bioSaveError}
                  </p>
                ) : null}
              </div>
              <div className="user-profile-actions">
                <button
                  type="button"
                  className="user-profile-btn user-profile-btn--logout"
                  onClick={handleLogout}
                >
                  Выйти из аккаунта
                </button>
              </div>
            </>
          ) : (
            <>
              {peerLoading ? (
                <p className="user-profile-hint">Загрузка…</p>
              ) : (
                <>
                  {bioDisplay ? (
                    <p className="user-profile-bio">{bioDisplay}</p>
                  ) : (
                    <p className="user-profile-bio user-profile-bio--empty">Пользователь пока ничего не написал о себе.</p>
                  )}
                  {peerError ? <p className="user-profile-peer-error">{peerError}</p> : null}
                  <div className="user-profile-actions user-profile-actions--friend">
                    {friendStatus === 'loading' ? (
                      <span className="user-profile-hint">…</span>
                    ) : friendStatus === 'friends' ? (
                      <div className="user-profile-friend-row-wrap">
                        <div className="user-profile-friend-row">
                          <span className="user-profile-friend-badge">
                            Вы в друзьях
                          </span>
                          <button
                            type="button"
                            className="user-profile-btn user-profile-btn--remove-friend"
                            disabled={friendBusy}
                            onClick={() => void confirmRemoveFriend()}
                          >
                            {friendBusy ? '…' : 'Удалить из друзей'}
                          </button>
                        </div>
                      </div>
                    ) : friendStatus === 'outgoing' ? (
                      <button
                        type="button"
                        className="user-profile-btn user-profile-btn--secondary"
                        disabled={friendBusy}
                        onClick={() => void runFriendAction('cancel')}
                      >
                        Отменить заявку
                      </button>
                    ) : friendStatus === 'incoming' ? (
                      <>
                        <button
                          type="button"
                          className="user-profile-btn user-profile-btn--primary"
                          disabled={friendBusy}
                          onClick={() => void runFriendAction('accept')}
                        >
                          Принять заявку
                        </button>
                        <button
                          type="button"
                          className="user-profile-btn user-profile-btn--secondary"
                          disabled={friendBusy}
                          onClick={() => void runFriendAction('cancel')}
                        >
                          Отклонить
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="user-profile-btn user-profile-btn--primary"
                        disabled={friendBusy}
                        onClick={() => void runFriendAction('request')}
                      >
                        Добавить в друзья
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  const soundMenuPortal =
    soundMenuPos && notificationPrefs
      ? createPortal(
          <div
            ref={soundMenuRef}
            className="user-profile-sound-menu"
            style={{ left: soundMenuPos.x, top: soundMenuPos.y }}
            role="menu"
            aria-label="Мелодия уведомления"
          >
            <div className="user-profile-sound-menu__title">Мелодия</div>
            <ul className="user-profile-sound-menu__list">
              {NOTIFICATION_SOUNDS.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={notificationPrefs.soundId === s.id}
                    className={
                      'user-profile-sound-menu__item' +
                      (notificationPrefs.soundId === s.id
                        ? ' user-profile-sound-menu__item--active'
                        : '')
                    }
                    onClick={() => {
                      patchNotificationPrefs({ soundId: s.id });
                      setSoundMenuPos(null);
                    }}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="user-profile-sound-menu__preview"
              disabled={notificationPrefs.notificationVolume === 0}
              onClick={() => {
                handlePreviewNotificationSound();
              }}
            >
              Прослушать
            </button>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {createPortal(modalTree, document.body)}
      {soundMenuPortal}
    </>
  );
}
