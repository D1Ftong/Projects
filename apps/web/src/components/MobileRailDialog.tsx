import { useEffect, useRef } from "react";
import type { RailTab } from "../hooks/useRailStorage";
import { RAIL_MENU_ITEMS } from "./railMenuItems";

const RAIL_CLOSE_ANIM_MS = 260;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  active: RailTab;
  onSelect: (tab: RailTab) => void;
  onInstallClick: () => void;
  incomingFriendRequests?: number;
};

export function MobileRailDialog({
  open,
  onOpenChange,
  active,
  onSelect,
  onInstallClick,
  incomingFriendRequests = 0,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      el.classList.remove("mobile-rail-dialog--closing");
      el.classList.add("mobile-rail-dialog--open");
    } else if (el.open && !el.classList.contains("mobile-rail-dialog--closing")) {
      el.classList.remove("mobile-rail-dialog--open");
      el.classList.add("mobile-rail-dialog--closing");
      closeTimerRef.current = window.setTimeout(() => {
        el.close();
      }, RAIL_CLOSE_ANIM_MS);
    }
  }, [open]);

  useEffect(
    () => () => {
      if (closeTimerRef.current != null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  return (
    <dialog
      ref={ref}
      id="mobile-rail-dialog"
      className="mobile-rail-dialog"
      aria-labelledby="mobile-rail-title"
      onClose={() => {
        ref.current?.classList.remove("mobile-rail-dialog--open");
        ref.current?.classList.remove("mobile-rail-dialog--closing");
        onOpenChange(false);
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          onOpenChange(false);
        }
      }}
    >
      <div
        className="mobile-rail-dialog__panel"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="mobile-rail-dialog__head">
          <h2 className="mobile-rail-dialog__title" id="mobile-rail-title">
            Разделы
          </h2>
          <button
            type="button"
            className="mobile-rail-dialog__close"
            aria-label="Закрыть"
            onClick={() => onOpenChange(false)}
          >
            ×
          </button>
        </header>
        <nav className="mobile-rail-dialog__nav" aria-label="Разделы списка чатов">
          {RAIL_MENU_ITEMS.map(({ tab, label, hint }) => {
            const pending =
              tab === "friends" ? Math.max(0, incomingFriendRequests) : 0;
            const a11y =
              pending > 0
                ? `${hint}. Входящих заявок в друзья: ${pending}`
                : hint;
            return (
              <button
                key={tab}
                type="button"
                className={
                  "mobile-rail-dialog__item" +
                  (active === tab ? " mobile-rail-dialog__item--active" : "")
                }
                aria-label={a11y}
                aria-current={active === tab ? "true" : undefined}
                onClick={() => {
                  onSelect(tab);
                  onOpenChange(false);
                }}
              >
                <span className="mobile-rail-dialog__item-icon" aria-hidden>
                  {tab === "all" ? "💬" : null}
                  {tab === "friends" ? "👥" : null}
                  {tab === "folders" ? "📁" : null}
                  {tab === "starred" ? "⭐" : null}
                  {tab === "archive" ? "📦" : null}
                </span>
                <span className="mobile-rail-dialog__item-text">
                  <span className="mobile-rail-dialog__item-label">{label}</span>
                  <span className="mobile-rail-dialog__item-hint">{hint}</span>
                </span>
                {pending > 0 ? (
                  <span className="mobile-rail-dialog__badge">
                    {pending > 9 ? "9+" : pending}
                  </span>
                ) : null}
              </button>
            );
          })}
          <button
            type="button"
            className="mobile-rail-dialog__item mobile-rail-dialog__item--install"
            aria-label="Установить приложение"
            onClick={() => {
              onInstallClick();
              onOpenChange(false);
            }}
          >
            <span className="mobile-rail-dialog__item-icon" aria-hidden>
              ⬇
            </span>
            <span className="mobile-rail-dialog__item-text">
              <span className="mobile-rail-dialog__item-label">Установить</span>
              <span className="mobile-rail-dialog__item-hint">
                Скачать мобильную версию
              </span>
            </span>
          </button>
        </nav>
      </div>
    </dialog>
  );
}
