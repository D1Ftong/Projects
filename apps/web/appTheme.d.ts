export function getAppTheme(): "light" | "dark";
export function setAppTheme(mode: "light" | "dark"): void;
export function initAppTheme(): void;
export function toggleAppTheme(): void;
export function updateAppThemeButton(btn: HTMLButtonElement | null): void;
