import type { User } from "../types";
import { apiFetch } from "../api/client";
import { clearSession, clearSession, loadSession, saveSession } from "../session";

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type AuthMeResult =
  | { ok: true; user: User }
  | { ok: false; kind: "401" | "http"; status: number }
  | { ok: false; kind: "network"; attempts: number };

const MAX_ATTEMPTS = 3;

/**
 * GET /auth/me с повторами (мобильный сетевой флап до первого запроса).
 * При успехе сохраняет полную сессию в LS/SS/cookie.
 */
export async function fetchMeAndPersist(accessToken: string): Promise<AuthMeResult> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const r = await apiFetch("/api/v1/auth/me", { cache: "no-store" });
      lastStatus = r.status;
      if (r.ok) {
        const u = (await r.json()) as User;
        saveSession({ user: u, accessToken });
        return { ok: true, user: u };
      }
      if (r.status === 401) {
        clearSession();
        return { ok: false, kind: "401", status: 401 };
      }
      /* 5xx — повторим */
      if (attempt < MAX_ATTEMPTS - 1) {
        await delay(200 * (attempt + 1));
        continue;
      }
      return { ok: false, kind: "http", status: r.status };
    } catch {
      if (attempt < MAX_ATTEMPTS - 1) {
        await delay(250 * (attempt + 1));
        continue;
      }
      return { ok: false, kind: "network", attempts: MAX_ATTEMPTS };
    }
  }
  return { ok: false, kind: "http", status: lastStatus };
}

/**
 * После сетевой ошибки, если в хранилищах нет JSON, но cookie ещё есть токен —
 * открыть форму входа (без clearSession: пользователь может нажать «войти» снова или обновить страницу).
 */
export function shouldOpenAuthAfterNetworkFailure(): boolean {
  return loadSession() === null;
}
