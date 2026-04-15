/** Светлая / тёмная тема интерфейса приложения (не путать с пресетами чата). */

const STORAGE_KEY = "nodum.appTheme";

/** @returns {"light" | "dark"} */
export function getAppTheme() {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "light" ? "light" : "dark";
}

/** @param {"light" | "dark"} mode */
export function setAppTheme(mode) {
  const m = mode === "light" ? "light" : "dark";
  localStorage.setItem(STORAGE_KEY, m);
  document.documentElement.dataset.appTheme = m;
  document.documentElement.style.colorScheme = m;
  window.dispatchEvent(new CustomEvent("nodum-app-theme-changed"));
}

export function initAppTheme() {
  setAppTheme(getAppTheme());
}

export function toggleAppTheme() {
  setAppTheme(getAppTheme() === "dark" ? "light" : "dark");
}

/**
 * Обновить иконку кнопки переключения темы.
 * @param {HTMLButtonElement | null} btn
 */
export function updateAppThemeButton(btn) {
  if (!btn) return;
  const dark = getAppTheme() === "dark";
  btn.title = dark ? "Переключить на светлую тему" : "Переключить на тёмную тему";
  btn.setAttribute("aria-label", btn.title);
  /* Иконка обновляется из React (getAppTheme), здесь только подписи доступности */
}
