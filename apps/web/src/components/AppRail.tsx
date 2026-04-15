import type { RailTab } from "../hooks/useRailStorage";
import { RAIL_MENU_ITEMS } from "./railMenuItems";

type Props = {
  active: RailTab;
  onChange: (tab: RailTab) => void;
  onInstallClick: () => void;
  /** На узком экране rail скрыт — не рендерить снаружи или передать hidden */
  hidden?: boolean;
  /** Входящие заявки в друзья (бейдж на разделе «Друзья»). */
  incomingFriendRequests?: number;
};

export function AppRail({
  active,
  onChange,
  onInstallClick,
  hidden,
  incomingFriendRequests = 0,
}: Props) {
  if (hidden) return null;

  return (
    <nav className="app-rail" aria-label="Разделы">
      {RAIL_MENU_ITEMS.map(({ tab, label, hint }) => {
        const pending =
          tab === "friends" ? Math.max(0, incomingFriendRequests) : 0;
        const labelFull =
          pending > 0
            ? `${hint}. Входящих заявок в друзья: ${pending}`
            : hint;
        return (
          <button
            key={tab}
            type="button"
            className={
              "app-rail__btn" + (active === tab ? " app-rail__btn--active" : "")
            }
            title={labelFull}
            aria-label={labelFull}
            aria-current={active === tab ? "true" : undefined}
            onClick={() => onChange(tab)}
          >
            <span className="app-rail__icon-wrap">
              <span className="app-rail__icon" aria-hidden>
                {tab === "all" ? "💬" : null}
                {tab === "friends" ? "👥" : null}
                {tab === "folders" ? "📁" : null}
                {tab === "starred" ? "⭐" : null}
                {tab === "archive" ? "📦" : null}
              </span>
              {pending > 0 ? (
                <span className="app-rail__badge" aria-hidden>
                  {pending > 9 ? "9+" : pending}
                </span>
              ) : null}
            </span>
            <span className="app-rail__label">{label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className="app-rail__btn app-rail__btn--install"
        title="Установить приложение"
        aria-label="Установить приложение"
        onClick={onInstallClick}
      >
        <span className="app-rail__icon-wrap">
          <span className="app-rail__icon" aria-hidden>
            ⬇
          </span>
        </span>
        <span className="app-rail__label">Установить приложение</span>
      </button>
    </nav>
  );
}
