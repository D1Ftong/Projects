export const ACTIVE_CHAT_ID: string;

export type ThemePreset = {
  id: string;
  name: string;
  hue: number;
  accentSat: number;
  pattern: string;
};

export const THEME_PRESETS: readonly ThemePreset[];
export const CUSTOM_COLORS_STORAGE_KEY: string;

export function getStoredPresetId(chatId: string): string;
export function setStoredPresetId(chatId: string, presetId: string): void;
export function getCustomColors(): Record<string, string>;
export function setCustomColors(partial: Partial<Record<string, string>>): void;
export function resetCustomColorsToDefault(): void;
export function presetSwatchColor(p: ThemePreset): string;
export function applyPresetById(presetId: string): void;
export function initChatTheme(): string;
