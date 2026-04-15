declare module "../../appTheme.js" {
  export function getAppTheme(): "light" | "dark";
  export function initAppTheme(): void;
  export function toggleAppTheme(): void;
  export function updateAppThemeButton(btn: HTMLButtonElement | null): void;
}

declare module "../../chatTheme.js" {
  export const ACTIVE_CHAT_ID: string;
  export const THEME_PRESETS: readonly {
    id: string;
    name: string;
    hue: number;
    accentSat: number;
    pattern: string;
  }[];
  export const CUSTOM_COLORS_STORAGE_KEY: string;
  export function getStoredPresetId(chatId: string): string;
  export function setStoredPresetId(chatId: string, presetId: string): void;
  export function getCustomColors(): Record<string, string>;
  export function setCustomColors(partial: Partial<Record<string, string>>): void;
  export function resetCustomColorsToDefault(): void;
  export function presetSwatchColor(p: {
    id: string;
    name: string;
    hue: number;
    accentSat: number;
    pattern: string;
  }): string;
  export function applyPresetById(presetId: string): void;
  export function initChatTheme(): string;
}

declare module "../../themeTransition.js" {
  export function runWithThemeAnimation(updateFn: () => void): void;
}
