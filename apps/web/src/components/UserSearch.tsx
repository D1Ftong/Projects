import {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
} from "react";

const API_BASE = "";

function SearchMagnifierIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M16.5 16.5 21 21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type PublicUser = {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
  bio?: string;
  /** Тема карточки профиля (с сервера). */
  profileTheme?: string;
  /** Время последней активности (мс), с API профиля / поиска. */
  lastSeenAt?: number | null;
};

type Props = {
  currentUserId?: string;
  onSelectUser?: (user: PublicUser) => void;
  /** Узкий сайдбар: только кнопка-лупа; поле и результаты — во всплывающей панели */
  iconOnly?: boolean;
};

export function UserSearch({
  currentUserId,
  onSelectUser,
  iconOnly = false,
}: Props) {
  const [value, setValue] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [popoverBox, setPopoverBox] = useState({ top: 0, left: 0, width: 360 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value.trim()), 300);
    return () => window.clearTimeout(t);
  }, [value]);

  useEffect(() => {
    if (debounced.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const url = `${API_BASE}/api/v1/users/search?q=${encodeURIComponent(debounced)}`;

    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(
            typeof err.error === "string" ? err.error : `HTTP ${res.status}`
          );
        }
        return res.json() as Promise<{ users: PublicUser[] }>;
      })
      .then((data) => {
        if (cancelled) return;
        const list = (data.users ?? []).filter(
          (u) => !currentUserId || u.id !== currentUserId
        );
        setResults(list);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setResults([]);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debounced, currentUserId]);

  const handlePick = useCallback(
    (user: PublicUser) => {
      onSelectUser?.(user);
      setOpen(false);
      setPanelOpen(false);
      setValue("");
      setDebounced("");
      setResults([]);
    },
    [onSelectUser]
  );

  const showPanel =
    open && debounced.length >= 2 && (loading || error || results.length >= 0);

  const layoutPopover = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = Math.min(360, window.innerWidth - 24);
    const left = Math.min(
      window.innerWidth - w - 12,
      Math.max(12, r.left + r.width / 2 - w / 2)
    );
    setPopoverBox({ top: r.bottom + 8, left, width: w });
  }, []);

  useLayoutEffect(() => {
    if (!iconOnly || !panelOpen) return;
    layoutPopover();
  }, [iconOnly, panelOpen, layoutPopover]);

  useEffect(() => {
    if (!iconOnly || !panelOpen) return;
    const ro = () => layoutPopover();
    window.addEventListener("resize", ro);
    window.addEventListener("scroll", ro, true);
    return () => {
      window.removeEventListener("resize", ro);
      window.removeEventListener("scroll", ro, true);
    };
  }, [iconOnly, panelOpen, layoutPopover]);

  useEffect(() => {
    if (!iconOnly || !panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPanelOpen(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [iconOnly, panelOpen]);

  useEffect(() => {
    if (!iconOnly || !panelOpen) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [iconOnly, panelOpen]);

  const resultsList = showPanel ? (
    <div
      id="search-results"
      className="search-results"
      role="listbox"
      hidden={false}
    >
      {loading && <div className="search-empty">Поиск…</div>}
      {!loading && error && <div className="search-empty">{error}</div>}
      {!loading && !error && results.length === 0 && (
        <div className="search-empty">Никого не найдено</div>
      )}
      {!loading &&
        !error &&
        results.map((u) => (
          <button
            key={u.id}
            type="button"
            className="search-result-item"
            role="option"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handlePick(u)}
          >
            <div className="search-result-avatar">
              {u.avatar ? (
                <img src={u.avatar} alt="" />
              ) : (
                <span>{u.firstName.charAt(0).toUpperCase()}</span>
              )}
            </div>
            <div className="search-result-info">
              <div className="search-result-name">
                {u.firstName} {u.lastName ?? ""}
              </div>
              <div className="search-result-username">@{u.username}</div>
            </div>
          </button>
        ))}
    </div>
  ) : null;

  if (iconOnly) {
    return (
      <div className="search-wrap search-wrap--icon-only">
        <button
          ref={btnRef}
          type="button"
          className="btn-sidebar-search"
          aria-label="Поиск по @логину или имени"
          aria-expanded={panelOpen}
          onClick={() => {
            setPanelOpen((v) => !v);
            setOpen(true);
          }}
        >
          <SearchMagnifierIcon className="btn-sidebar-search__icon" />
        </button>
        {panelOpen ? (
          <>
            <div
              className="search-popover-backdrop"
              role="presentation"
              onClick={() => {
                setPanelOpen(false);
                setOpen(false);
              }}
            />
            <div
              className="search-popover"
              role="dialog"
              aria-label="Поиск пользователей"
              style={{
                top: popoverBox.top,
                left: popoverBox.left,
                width: popoverBox.width,
              }}
            >
              <div className="search-field">
                <span className="search-field__icon" aria-hidden>
                  <SearchMagnifierIcon />
                </span>
                <input
                  ref={inputRef}
                  className="search search--infield search--popover"
                  type="search"
                  placeholder="Поиск"
                  autoComplete="off"
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setOpen(true);
                  }}
                  onFocus={() => setOpen(true)}
                  aria-autocomplete="list"
                  aria-expanded={showPanel}
                />
              </div>
              {resultsList}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="search-wrap">
      <div className="search-field">
        <span className="search-field__icon" aria-hidden>
          <SearchMagnifierIcon />
        </span>
        <input
          className="search search--infield"
          type="search"
          placeholder="Поиск"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 200);
          }}
          aria-autocomplete="list"
          aria-expanded={showPanel}
        />
      </div>
      {resultsList}
    </div>
  );
}
