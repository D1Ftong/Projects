/**
 * Плавное переключение темы: View Transitions API (весь экран, в т.ч. градиент)
 * или интерполяция @property на :root в браузерах без API.
 */

/**
 * @param {() => void} updateFn — синхронно меняет тему (dataset, style, applyChatTheme и т.д.)
 */
export function runWithThemeAnimation(updateFn) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    updateFn();
    return;
  }
  if (typeof document.startViewTransition === "function") {
    document.startViewTransition(() => {
      updateFn();
    });
    return;
  }
  updateFn();
}
