import { useEffect, useRef, useState, useCallback } from "react";
import {
  ACTIVE_CHAT_ID,
  THEME_PRESETS,
  applyPresetById,
  getCustomColors,
  getStoredPresetId,
  presetSwatchColor,
  resetCustomColorsToDefault,
  setCustomColors,
  setStoredPresetId,
} from "../../chatTheme.js";
import { runWithThemeAnimation } from "../../themeTransition.js";

const CUSTOM_KEYS = [
  "gradient",
  "panel",
  "feed",
  "bubbleIn",
  "bubbleOut",
  "composer",
  "accent",
] as const;

type CustomKey = (typeof CUSTOM_KEYS)[number];

/**
 * Модалка выбора темы чата: #dialog-chat-theme, #theme-grid, #theme-custom-panel.
 */
export function ChatThemeDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [currentPresetId, setCurrentPresetId] = useState(() =>
    getStoredPresetId(ACTIVE_CHAT_ID)
  );
  const [customColors, setCustomColorsState] = useState(() =>
    getCustomColors()
  );

  const syncCustomFromStorage = useCallback(() => {
    setCustomColorsState({ ...getCustomColors() });
  }, []);

  const openDialog = useCallback(() => {
    const id = getStoredPresetId(ACTIVE_CHAT_ID);
    setCurrentPresetId(id);
    syncCustomFromStorage();
    dialogRef.current?.showModal();
  }, [syncCustomFromStorage]);

  useEffect(() => {
    const btn = document.getElementById("btn-chat-theme");
    if (!btn) return;
    btn.addEventListener("click", openDialog);
    return () => btn.removeEventListener("click", openDialog);
  }, [openDialog]);

  const selectPreset = (presetId: string) => {
    runWithThemeAnimation(() => {
      setStoredPresetId(ACTIVE_CHAT_ID, presetId);
      applyPresetById(presetId);
      setCurrentPresetId(presetId);
      syncCustomFromStorage();
      if (presetId !== "custom") {
        dialogRef.current?.close();
      }
    });
  };

  const onCustomInput = (key: CustomKey, value: string) => {
    setCustomColors({ [key]: value });
    applyPresetById("custom");
    setCustomColorsState({ ...getCustomColors() });
  };

  const onResetCustom = () => {
    runWithThemeAnimation(() => {
      resetCustomColorsToDefault();
      applyPresetById("custom");
      setCurrentPresetId("custom");
      syncCustomFromStorage();
    });
  };

  const showCustomPanel = currentPresetId === "custom";

  return (
    <dialog
      ref={dialogRef}
      id="dialog-chat-theme"
      className="sheet sheet--chat-theme"
      aria-labelledby="dialog-chat-theme-title"
      onClick={(e) => {
        if (e.target === dialogRef.current) dialogRef.current?.close();
      }}
    >
      <div className="sheet__inner">
        <header className="sheet__head">
          <div className="sheet__head-main">
            <p className="sheet__kicker">Оформление переписки</p>
            <h2 className="sheet__title" id="dialog-chat-theme-title">
              Тема этого чата
            </h2>
          </div>
          <button
            type="button"
            className="sheet__close"
            id="dialog-chat-theme-close"
            aria-label="Закрыть"
            onClick={() => dialogRef.current?.close()}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="sheet__lead-box">
          <p className="sheet__lead">
            Пресеты задают оттенок и фон области переписки. «Своя» — полная
            настройка цветов для этого чата; не путайте с переключателем светлой
            / тёмной темы приложения в сайдбаре.
          </p>
        </div>

        <div id="theme-grid" className="theme-grid" role="list">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={
                "theme-preset" +
                (p.id === currentPresetId ? " is-active" : "") +
                (p.id === "custom" ? " theme-preset--custom" : "")
              }
              data-preset={p.id}
              role="listitem"
              onClick={() => selectPreset(p.id)}
            >
              <span
                className={
                  "theme-preset__ring" +
                  (p.id === "custom" ? " theme-preset__ring--custom" : "")
                }
                style={
                  p.id === "custom"
                    ? undefined
                    : { background: presetSwatchColor(p) }
                }
              />
              <span className="theme-preset__name">{p.name}</span>
            </button>
          ))}
        </div>

        <div
          id="theme-custom-panel"
          className="theme-custom-panel"
          hidden={!showCustomPanel}
        >
          <p className="theme-custom-panel__hint">
            Семь цветов: градиент фона, панели, лента, пузыри входящий /
            исходящий, композер и акцент (кнопка отправки).
          </p>
          <div className="theme-custom-grid">
            {CUSTOM_KEYS.map((key) => (
              <label key={key} className="theme-custom-field">
                <span className="theme-custom-field__label">{labelFor(key)}</span>
                <input
                  type="color"
                  data-custom-key={key}
                  value={customColors[key] ?? "#000000"}
                  onInput={(e) => {
                    const v = (e.target as HTMLInputElement).value;
                    onCustomInput(key, v);
                  }}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="theme-custom-reset"
            id="theme-custom-reset"
            onClick={onResetCustom}
          >
            Сбросить
          </button>
        </div>
      </div>
    </dialog>
  );
}

function labelFor(key: CustomKey): string {
  const m: Record<CustomKey, string> = {
    gradient: "Градиент фона",
    panel: "Панели",
    feed: "Лента",
    bubbleIn: "Пузырь входящий",
    bubbleOut: "Пузырь исходящий",
    composer: "Композер",
    accent: "Акцент",
  };
  return m[key];
}
