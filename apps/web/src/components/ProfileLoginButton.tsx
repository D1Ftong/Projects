import { useCallback, useEffect, useMemo, useRef } from 'react';

const LONG_PRESS_MS = 550;

type Props = {
  username: string;
  /** Имя из профиля (ФИО); если задано — показываем его вместо @login */
  displayName?: string;
  /** Явная подпись вместо displayName (редко нужно) */
  label?: string;
  /** stacked: имя + @login строкой ниже (шапка чата); inline — одна строка (сайдбар) */
  variant?: 'stacked' | 'inline';
  className?: string;
  title?: string;
  onOpenProfile: () => void;
  onTagCopied?: () => void;
};

function tagForClipboard(username: string): string {
  const u = username.trim();
  return u.startsWith('@') ? u : `@${u}`;
}

/**
 * ЛКМ / короткий тап: копировать @логин и вызвать onTagCopied.
 * ПКМ: открыть профиль (модалка).
 * Тач: долгое нажатие — открыть профиль (как ПКМ).
 */
export function ProfileLoginButton({
  username,
  displayName,
  label,
  variant = 'inline',
  className = '',
  title,
  onOpenProfile,
  onTagCopied,
}: Props) {
  const coarse = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches,
    [],
  );

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOpenedRef = useRef(false);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current != null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

  const primary = (label ?? displayName)?.trim() || '';
  const stacked = variant === 'stacked' && primary.length > 0;
  const singleLine = primary || `@${username}`;

  const tip =
    title ??
    (coarse
      ? 'Короткий тап — копировать тег · удерживать — профиль'
      : `ЛКМ — копировать ${tagForClipboard(username)}, ПКМ — профиль`);

  const copyTag = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(tagForClipboard(username));
      onTagCopied?.();
    } catch {
      /* ignore */
    }
  }, [onTagCopied, username]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!coarse) return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (e.button !== 0) return;
      longPressOpenedRef.current = false;
      clearLongPressTimer();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        longPressOpenedRef.current = true;
        onOpenProfile();
      }, LONG_PRESS_MS);
    },
    [clearLongPressTimer, coarse, onOpenProfile],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!coarse) return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      const hadTimer = longPressTimerRef.current != null;
      clearLongPressTimer();
      if (hadTimer && !longPressOpenedRef.current) {
        void copyTag();
      }
      longPressOpenedRef.current = false;
    },
    [clearLongPressTimer, coarse, copyTag],
  );

  const handlePointerCancel = useCallback(() => {
    if (!coarse) return;
    clearLongPressTimer();
    longPressOpenedRef.current = false;
  }, [clearLongPressTimer, coarse]);

  return (
    <button
      type="button"
      className={className}
      title={tip}
      style={{ touchAction: 'manipulation' }}
      onClick={(e) => {
        if (coarse) {
          e.preventDefault();
          return;
        }
        void copyTag();
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenProfile();
      }}
    >
      {stacked ? (
        <span className="profile-login-btn__stack">
          <span className="profile-login-btn__name">{primary}</span>
          <span className="profile-login-btn__handle">@{username}</span>
        </span>
      ) : (
        <span className="profile-login-btn__single">{singleLine}</span>
      )}
    </button>
  );
}
