import type { User } from "./types";
import { clearPendingProfileEmail } from "./auth/pendingProfileEmail";

const SESSION_KEY = "nodum_session";
const LEGACY_USER_KEY = "nodum_user";

/** Дублируем в sessionStorage: на части iOS/WebKit localStorage ведёт себя нестабильнее вкладки. */
const SESSION_KEY_SS = "nodum_session";

/**
 * Резервная копия только JWT (маленькая строка). На части мобильных браузеров localStorage
 * бывает пуст после перезагрузки, cookie — чаще сохраняется для того же origin.
 */
const ACCESS_TOKEN_COOKIE = "nodum_at";

export type StoredSession = {
  user: User;
  accessToken: string;
};

function parseSessionJson(raw: string): StoredSession | null {
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object") return null;
    const rec = o as Record<string, unknown>;
    if (
      rec.user &&
      typeof rec.accessToken === "string" &&
      typeof (rec.user as User).id === "string"
    ) {
      return { user: rec.user as User, accessToken: rec.accessToken };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Чтение сырой строки: localStorage, затем sessionStorage (fallback). */
function readSessionRaw(): string | null {
  try {
    if (typeof localStorage !== "undefined") {
      const v = localStorage.getItem(SESSION_KEY);
      if (v) return v;
    }
  } catch {
    /* SecurityError, quota, отключено в настройках */
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      const v = sessionStorage.getItem(SESSION_KEY_SS);
      if (v) return v;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readAccessTokenFromCookie(): string | null {
  if (typeof document === "undefined") return null;
  const needle = `${ACCESS_TOKEN_COOKIE}=`;
  const parts = document.cookie.split("; ");
  for (const p of parts) {
    if (p.startsWith(needle)) {
      const raw = p.slice(needle.length);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

function setAccessTokenCookie(token: string): void {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 7;
  const secure =
    typeof location !== "undefined" && location.protocol === "https:";
  let c = `${ACCESS_TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  if (secure) c += "; Secure";
  document.cookie = c;
}

function clearAccessTokenCookie(): void {
  if (typeof document === "undefined") return;
  const secure =
    typeof location !== "undefined" && location.protocol === "https:";
  let c = `${ACCESS_TOKEN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  if (secure) c += "; Secure";
  document.cookie = c;
}

export function loadSession(): StoredSession | null {
  const raw = readSessionRaw();
  if (!raw) return null;
  return parseSessionJson(raw);
}

/**
 * Однократное чтение для начального состояния React (один вызов loadSession внутри).
 */
export function getInitialAuthState(): {
  user: User | null;
  isAuthOpen: boolean;
} {
  const s = loadSession();
  if (s) {
    return { user: s.user, isAuthOpen: false };
  }
  if (readAccessTokenFromCookie()) {
    /* Есть JWT в cookie — ждём /auth/me, форму входа не показываем. */
    return { user: null, isAuthOpen: false };
  }
  return { user: null, isAuthOpen: true };
}

function writeSessionStorages(json: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(SESSION_KEY, json);
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(SESSION_KEY_SS, json);
    }
  } catch {
    /* ignore */
  }
}

export function saveSession(session: StoredSession): void {
  const json = JSON.stringify(session);
  writeSessionStorages(json);
  setAccessTokenCookie(session.accessToken);
  clearPendingProfileEmail();
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(LEGACY_USER_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function clearSession(): void {
  clearAccessTokenCookie();
  clearPendingProfileEmail();
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LEGACY_USER_KEY);
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(SESSION_KEY_SS);
    }
  } catch {
    /* ignore */
  }
}

export function getAccessToken(): string | null {
  return loadSession()?.accessToken ?? readAccessTokenFromCookie();
}

export function readLegacyUserJson(): string | null {
  try {
    if (typeof localStorage !== "undefined") {
      const v = localStorage.getItem(LEGACY_USER_KEY);
      if (v) return v;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** true, если профиль в LS/SS отсутствует, но есть токен (часто только cookie). */
export function hasTokenWithoutFullSession(): boolean {
  return loadSession() === null && !!readAccessTokenFromCookie();
}
