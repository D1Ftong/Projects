/**
 * Базовый URL API без завершающего слэша.
 * Пусто = тот же origin (dev: Vite proxy на :3001).
 * Прод: `VITE_API_ORIGIN=https://api.example.com` — без суффикса `/api`
 * (иначе пути вида `/api/v1/...` превращаются в `/api/api/v1/...` и PATCH/DELETE дают 404).
 */
export function getApiOrigin(): string {
  const v = import.meta.env.VITE_API_ORIGIN;
  if (typeof v === "string" && v.length > 0) {
    return v.replace(/\/$/, "");
  }
  return "";
}

/** Абсолютный URL для fetch (путь с ведущим `/`). */
export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  const o = getApiOrigin();
  return o ? `${o}${p}` : p;
}
