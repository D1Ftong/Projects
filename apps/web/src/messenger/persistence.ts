/**
 * Абстракция хранилища: веб — localStorage + зеркало в sessionStorage
 * (как для сессии: часть мобильных WebKit теряет только localStorage при F5).
 */
export interface PersistenceAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class DualWebPersistence implements PersistenceAdapter {
  getItem(key: string): string | null {
    try {
      if (typeof localStorage !== "undefined") {
        const v = localStorage.getItem(key);
        if (v) return v;
      }
    } catch {
      /* ignore */
    }
    try {
      if (typeof sessionStorage !== "undefined") {
        return sessionStorage.getItem(key);
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  setItem(key: string, value: string): void {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, value);
      }
    } catch {
      /* quota */
    }
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(key, value);
      }
    } catch {
      /* ignore */
    }
  }

  removeItem(key: string): void {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
  }
}

let adapter: PersistenceAdapter = new DualWebPersistence();

export function setPersistenceAdapter(next: PersistenceAdapter): void {
  adapter = next;
}

export function getPersistence(): PersistenceAdapter {
  return adapter;
}
