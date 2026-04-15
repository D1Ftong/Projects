import { useEffect } from "react";
import {
  initAppTheme,
  toggleAppTheme,
  updateAppThemeButton,
} from "../../appTheme.js";
import {
  ACTIVE_CHAT_ID,
  applyPresetById,
  getStoredPresetId,
  initChatTheme,
} from "../../chatTheme.js";
import { runWithThemeAnimation } from "../../themeTransition.js";

/**
 * Инициализация темы приложения и чата, nodum-theme-ready, обработчик #btn-app-theme.
 */
export function ThemeBootstrap() {
  useEffect(() => {
    initAppTheme();
    const btn = document.getElementById(
      "btn-app-theme"
    ) as HTMLButtonElement | null;
    updateAppThemeButton(btn);
    initChatTheme();
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        document.documentElement.classList.add("nodum-theme-ready");
      });
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const btn = document.getElementById("btn-app-theme");
    if (!btn) return;
    const handler = () => {
      runWithThemeAnimation(() => {
        toggleAppTheme();
        updateAppThemeButton(btn as HTMLButtonElement);
        applyPresetById(getStoredPresetId(ACTIVE_CHAT_ID));
      });
    };
    btn.addEventListener("click", handler);
    return () => btn.removeEventListener("click", handler);
  }, []);

  return null;
}
