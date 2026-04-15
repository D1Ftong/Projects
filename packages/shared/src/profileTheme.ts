export const PROFILE_THEME_IDS = [
  "nodum",
  "forest",
  "ocean",
  "sunset",
  "mono",
  "aurora",
] as const;

export type ProfileThemeId = (typeof PROFILE_THEME_IDS)[number];

export function normalizeProfileTheme(raw: unknown): ProfileThemeId {
  if (typeof raw !== "string") return "nodum";
  const t = raw.trim().toLowerCase();
  return (PROFILE_THEME_IDS as readonly string[]).includes(t)
    ? (t as ProfileThemeId)
    : "nodum";
}

/** Подписи для UI (русский). */
export const PROFILE_THEME_LABELS: Record<ProfileThemeId, string> = {
  nodum: "Nodum",
  forest: "Лес",
  ocean: "Океан",
  sunset: "Закат",
  mono: "Моно",
  aurora: "Аврора",
};
