import { apiUrl } from "./config";
import { getAccessToken } from "../session";

/**
 * Обёртка над fetch: базовый URL из `VITE_API_ORIGIN`, заголовок `Authorization` при наличии сессии.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = apiUrl(path);
  const headers = new Headers(init?.headers);
  const t = getAccessToken();
  if (t) {
    headers.set("Authorization", `Bearer ${t}`);
  }
  return fetch(url, { ...init, headers });
}
