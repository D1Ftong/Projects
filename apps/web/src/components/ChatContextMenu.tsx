import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { ChatFolder } from "../hooks/useRailStorage";

export type ChatContextTarget = {
  peerId: string;
  label: string;
};

type Props = {
  open: boolean;
  anchorX: number;
  anchorY: number;
  target: ChatContextTarget | null;
  onClose: () => void;
  folders: ChatFolder[];
  currentFolderId: string;
  isPinned: boolean;
  isStarred: boolean;
  isArchived: boolean;
  isMuted: boolean;
  onTogglePin: () => void;
  onToggleStar: () => void;
  onToggleMute: () => void;
  onToggleArchive: () => void;
  onSetFolder: (folderId: string | null) => void;
  onCreateFolder: () => void;
  onDownload: () => void;
  /** Родитель показывает выбор: удалить у себя или у всех. */
  onRequestDeleteConversation: (target: ChatContextTarget) => void;
};

const iconProps = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function IconPin({ off }: { off?: boolean }) {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M12 17v5M9 3h6v6l4 2v2H5v-2l4-2V3z" />
      {off ? <line x1="4" y1="4" x2="20" y2="20" /> : null}
    </svg>
  );
}

function IconStar({ filled }: { filled?: boolean }) {
  return (
    <svg {...iconProps} aria-hidden>
      {filled ? (
        <path
          d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
          fill="currentColor"
          stroke="none"
        />
      ) : (
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      )}
    </svg>
  );
}

function IconBell({ muted }: { muted?: boolean }) {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />
      {muted ? <line x1="4" y1="4" x2="20" y2="20" /> : null}
    </svg>
  );
}

function IconFolder() {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
  );
}

function IconArchive() {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg {...iconProps} aria-hidden>
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14zM10 11v6M14 11v6" />
    </svg>
  );
}

function IconChevron() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function ChatContextMenu({
  open,
  anchorX,
  anchorY,
  target,
  onClose,
  folders,
  currentFolderId,
  isPinned,
  isStarred,
  isArchived,
  isMuted,
  onTogglePin,
  onToggleStar,
  onToggleMute,
  onToggleArchive,
  onSetFolder,
  onCreateFolder,
  onDownload,
  onRequestDeleteConversation,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [foldersOpen, setFoldersOpen] = useState(false);

  useEffect(() => {
    if (!open) setFoldersOpen(false);
  }, [open]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!open || !el) return;
    const pad = 8;
    const vv = window.visualViewport;
    const vw = vv?.width ?? window.innerWidth;
    const vh = vv?.height ?? window.innerHeight;
    const vx = vv?.offsetLeft ?? 0;
    const vy = vv?.offsetTop ?? 0;
    const r = el.getBoundingClientRect();
    let left = anchorX;
    let top = anchorY;
    if (left + r.width > vx + vw - pad) {
      left = Math.max(pad + vx, vx + vw - r.width - pad);
    }
    if (top + r.height > vy + vh - pad) {
      top = Math.max(pad + vy, vy + vh - r.height - pad);
    }
    if (left < pad + vx) left = pad + vx;
    if (top < pad + vy) top = pad + vy;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [open, anchorX, anchorY, foldersOpen]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointer = (e: MouseEvent | PointerEvent) => {
      const el = rootRef.current;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      onClose();
    };
    const lists = document.querySelectorAll(".chat-list");
    const onScroll = () => onClose();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    lists.forEach((node) =>
      node.addEventListener("scroll", onScroll, { capture: true }),
    );
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      lists.forEach((node) =>
        node.removeEventListener("scroll", onScroll, { capture: true }),
      );
    };
  }, [open, onClose]);

  const run = useCallback(
    (fn: () => void) => {
      fn();
      onClose();
    },
    [onClose],
  );

  if (!open || !target) return null;

  const tree = (
    <div
      ref={rootRef}
      className="chat-context-menu"
      role="menu"
      aria-label={`Действия: ${target.label}`}
      style={{ position: "fixed", left: anchorX, top: anchorY, zIndex: 10060 }}
    >
      <button
        type="button"
        className="chat-context-menu__item"
        role="menuitem"
        onClick={() => run(onTogglePin)}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconPin off={isPinned} />
        </span>
        <span>{isPinned ? "Открепить" : "Закрепить"}</span>
      </button>

      <button
        type="button"
        className="chat-context-menu__item"
        role="menuitem"
        onClick={() => run(onToggleStar)}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconStar filled={isStarred} />
        </span>
        <span>{isStarred ? "Убрать из избранного" : "В избранное"}</span>
      </button>

      <button
        type="button"
        className="chat-context-menu__item"
        role="menuitem"
        onClick={() => run(onToggleMute)}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconBell muted={isMuted} />
        </span>
        <span>{isMuted ? "Включить уведомления" : "Выключить уведомления"}</span>
      </button>

      <div className="chat-context-menu__folder-block">
        <button
          type="button"
          className={
            "chat-context-menu__item chat-context-menu__item--folder-trigger" +
            (foldersOpen ? " chat-context-menu__item--open" : "")
          }
          role="menuitem"
          aria-expanded={foldersOpen}
          onClick={() => setFoldersOpen((v) => !v)}
        >
          <span className="chat-context-menu__icon" aria-hidden>
            <IconFolder />
          </span>
          <span className="chat-context-menu__grow">Добавить в папку</span>
          <span className="chat-context-menu__chevron" aria-hidden>
            <IconChevron />
          </span>
        </button>
        {foldersOpen ? (
          <div className="chat-context-menu__sublist" role="group">
            <button
              type="button"
              className={
                "chat-context-menu__subitem" +
                (currentFolderId === "" ? " chat-context-menu__subitem--active" : "")
              }
              onClick={() => {
                onSetFolder(null);
                onClose();
              }}
            >
              Без папки
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                className={
                  "chat-context-menu__subitem" +
                  (currentFolderId === f.id
                    ? " chat-context-menu__subitem--active"
                    : "")
                }
                onClick={() => {
                  onSetFolder(f.id);
                  onClose();
                }}
              >
                {f.name}
              </button>
            ))}
            <button
              type="button"
              className="chat-context-menu__subitem chat-context-menu__subitem--accent"
              onClick={() => {
                onCreateFolder();
                onClose();
              }}
            >
              + Создать папку…
            </button>
          </div>
        ) : null}
      </div>

      <div className="chat-context-menu__sep" role="separator" />

      <button
        type="button"
        className="chat-context-menu__item"
        role="menuitem"
        onClick={() => run(onDownload)}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconDownload />
        </span>
        <span>Скачать диалог</span>
      </button>

      <button
        type="button"
        className="chat-context-menu__item"
        role="menuitem"
        onClick={() => run(onToggleArchive)}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconArchive />
        </span>
        <span>{isArchived ? "Вернуть из архива" : "Архивировать"}</span>
      </button>

      <button
        type="button"
        className="chat-context-menu__item chat-context-menu__item--danger"
        role="menuitem"
        onClick={() => {
          onRequestDeleteConversation(target);
          onClose();
        }}
      >
        <span className="chat-context-menu__icon" aria-hidden>
          <IconTrash />
        </span>
        <span>Удалить весь диалог</span>
      </button>
    </div>
  );

  return createPortal(tree, document.body);
}

const rowSvgProps = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Жёлтая заливка задаётся родителем через `color` / класс (currentColor). */
export function ChatRowFavoriteStarIcon({
  className,
  "aria-label": ariaLabel,
}: {
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <svg
      {...rowSvgProps}
      className={className}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : undefined}
    >
      <path
        d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** Тот же значок, что «Выключить уведомления» в меню, уменьшенный для строки списка. */
export function ChatRowMutedBellIcon({
  className,
  "aria-label": ariaLabel,
}: {
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <svg
      {...rowSvgProps}
      className={className}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : undefined}
    >
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />
      <line x1="4" y1="4" x2="20" y2="20" />
    </svg>
  );
}

/** Значок закрепления в строке списка чатов (по центру верхней границы). */
export function ChatRowPinIcon({
  className,
  "aria-label": ariaLabel,
}: {
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <svg
      {...rowSvgProps}
      className={className}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : undefined}
    >
      <path d="M12 17v5M9 3h6v6l4 2v2H5v-2l4-2V3z" />
    </svg>
  );
}
