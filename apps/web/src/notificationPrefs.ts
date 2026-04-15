export type NotificationSoundId =
  | "crystal"
  | "pulse"
  | "echo"
  | "soft-bell"
  | "digital";

export type NotificationPrefs = {
  soundId: NotificationSoundId;
  popupEnabled: boolean;
  /**
   * 0 — режим «Не беспокоить» (без звука уведомлений).
   * 10–100 — громкость звука уведомлений (проценты).
   */
  notificationVolume: number;
};

export const NOTIFICATION_SOUNDS: { id: NotificationSoundId; label: string }[] = [
  { id: "crystal", label: "Crystal" },
  { id: "pulse", label: "Pulse" },
  { id: "echo", label: "Echo" },
  { id: "soft-bell", label: "Soft Bell" },
  { id: "digital", label: "Digital" },
];

const DEFAULT_PREFS: NotificationPrefs = {
  soundId: "crystal",
  popupEnabled: true,
  notificationVolume: 80,
};

function keyForUser(userId: string): string {
  return `nodum_notification_prefs:${userId}`;
}

function clampVolume(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_PREFS.notificationVolume;
  const v = Math.round(n);
  if (v <= 0) return 0;
  if (v < 10) return 10;
  return Math.min(100, v);
}

export function defaultNotificationPrefs(): NotificationPrefs {
  return { ...DEFAULT_PREFS };
}

/** Для воспроизведения: 0 = тишина, иначе множитель 0.1–1.0 */
export function notificationVolumeToGain(volume: number): number {
  if (volume <= 0) return 0;
  const v = volume < 10 ? 10 : Math.min(100, volume);
  return v / 100;
}

export function loadNotificationPrefs(userId: string): NotificationPrefs {
  try {
    const raw = localStorage.getItem(keyForUser(userId));
    if (!raw) return defaultNotificationPrefs();
    const data = JSON.parse(raw) as Record<string, unknown>;

    if (typeof data.notificationVolume === "number") {
      return {
        soundId: parseSoundId(data.soundId),
        popupEnabled: data.popupEnabled !== false,
        notificationVolume: clampVolume(data.notificationVolume as number),
      };
    }

    // Миграция со старого формата
    const legacySound = data.soundEnabled !== false;
    const legacyDnd =
      data.dndEnabled === true || data.soundEnabled === false;
    const vol = legacyDnd ? 0 : legacySound ? 80 : 0;

    return {
      soundId: parseSoundId(data.soundId),
      popupEnabled: data.popupEnabled !== false,
      notificationVolume: clampVolume(vol),
    };
  } catch {
    return defaultNotificationPrefs();
  }
}

function parseSoundId(v: unknown): NotificationSoundId {
  if (
    v === "pulse" ||
    v === "echo" ||
    v === "soft-bell" ||
    v === "digital" ||
    v === "crystal"
  ) {
    return v;
  }
  return "crystal";
}

export function saveNotificationPrefs(userId: string, prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(keyForUser(userId), JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}
