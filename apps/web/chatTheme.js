/**
 * Пресеты темы чата (цвет + паттерн) + смешение с системной светлой/тёмной темой приложения.
 */
import { getAppTheme } from "./appTheme.js";

export const ACTIVE_CHAT_ID = "assistant";

/** @typedef {{ id: string, name: string, hue: number, accentSat: number, pattern: string }} ThemePreset */

/** @type {ThemePreset[]} */
export const THEME_PRESETS = [
  /* Оттенки разнесены по радуге: красный → оранж → жёлтый → зелёный → циан → синий → фиолетовый */
  { id: "default", name: "Сталь · стандарт", hue: 198, accentSat: 28, pattern: "nodum" },
  { id: "cinema", name: "Кино", hue: 2, accentSat: 62, pattern: "film" },
  { id: "lounge", name: "Пурпур", hue: 278, accentSat: 52, pattern: "notes" },
  { id: "office", name: "Синий", hue: 230, accentSat: 44, pattern: "dots" },
  { id: "living", name: "Терракота", hue: 24, accentSat: 52, pattern: "waves" },
  { id: "library", name: "Янтарь", hue: 43, accentSat: 38, pattern: "shelves" },
  { id: "nature", name: "Листва", hue: 132, accentSat: 48, pattern: "leaves" },
  { id: "custom", name: "Своя", hue: 200, accentSat: 40, pattern: "nodum" }
];

const STORAGE_KEY = "nodum.chatThemes";
export const CUSTOM_COLORS_STORAGE_KEY = "nodum.chatThemeCustomColors";

/** Переменные кнопки «Отправить», задаваемые только пресетом «Своя» */
export const CUSTOM_SEND_PROPS = [
  "--theme-btn-send-bg",
  "--theme-btn-send-bg-hover",
  "--theme-btn-send-fg",
  "--theme-btn-send-fg-hover"
];

/** Ключи палитры «Своя» (тёмная тема приложения; для светлой — производные) */
export const DEFAULT_CUSTOM_COLORS = {
  gradient: "#1a2a40",
  panel: "#1a2332",
  feed: "#121a24",
  bubbleIn: "#1e2a3d",
  bubbleOut: "#2b3f5c",
  composer: "#1a2332",
  accent: "#34d399"
};

/** @typedef {typeof DEFAULT_CUSTOM_COLORS} CustomColors */

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

export function hexToRgb(hex) {
  const s = String(hex).replace(/^#/, "");
  if (s.length !== 6) return null;
  const n = parseInt(s, 16);
  if (Number.isNaN(n)) return null;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((x) =>
        clamp(Math.round(x), 0, 255)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      default:
        h = ((r - g) / d + 4) / 6;
    }
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h, s, l) {
  h /= 360;
  s /= 100;
  l /= 100;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = hue2rgb(p, q, h + 1 / 3);
  const g = hue2rgb(p, q, h);
  const b = hue2rgb(p, q, h - 1 / 3);
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}

export function hexToHsl(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return { h: 210, s: 22, l: 20 };
  return rgbToHsl(rgb.r, rgb.g, rgb.b);
}

export function hslToHex(h, s, l) {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  if (!A || !B) return a;
  return rgbToHex(A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t);
}

function lightSurface(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.35 + 5, 0, 14), 96);
}

function lightFeed(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.3 + 4, 0, 12), 98.5);
}

function lightBubbleIn(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.45 + 8, 0, 18), 94);
}

function lightBubbleOut(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.5 + 10, 0, 24), 88);
}

function borderFromPanelLight(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.4 + 6, 0, 16), 88);
}

function borderSubtleLight(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s * 0.35 + 5, 0, 14), 90);
}

function accentDotLight(hex) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, clamp(s + 5, 0, 65), 38);
}

function deriveSendDark(accentHex) {
  const { h, s, l } = hexToHsl(accentHex);
  return {
    bg: hslToHex(h, clamp(s * 0.55 + 6, 0, 42), clamp(l * 0.35 + 12, 18, 32)),
    bgHover: hslToHex(h, clamp(s * 0.6 + 8, 0, 48), clamp(l * 0.42 + 14, 22, 38)),
    fg: hslToHex(h, clamp(s + 25, 40, 90), clamp(75 + l * 0.1, 78, 94)),
    fgHover: hslToHex(h, clamp(s + 30, 45, 92), clamp(82 + l * 0.08, 85, 96))
  };
}

function deriveSendLight(accentHex) {
  const { h, s } = hexToHsl(accentHex);
  const g1 = hslToHex(h, clamp(s + 18, 0, 72), 42);
  const g2 = hslToHex(h, clamp(s + 12, 0, 68), 32);
  const h1 = hslToHex(h, 72, 46);
  const h2 = hslToHex(h, 68, 36);
  return {
    bg: `linear-gradient(145deg, ${g1}, ${g2})`,
    bgHover: `linear-gradient(145deg, ${h1}, ${h2})`,
    fg: "#fff",
    fgHover: "#fff"
  };
}

/**
 * Фон ленты: «лак» с заметным переливом, без перебивания базовой тёмной/светлой темы.
 * @param {number} h
 * @param {number} sat 0–100 (насыщенность ключевого цвета темы)
 * @param {boolean} isLight
 */
function buildIridescentAppGradient(h, sat, isLight) {
  const h1 = (h - 26 + 360) % 360;
  const h2 = (h - 10 + 360) % 360;
  const h3 = h;
  const h4 = (h + 16) % 360;
  const h5 = (h + 32) % 360;

  if (isLight) {
    const neutralA = "hsl(220, 10%, 97%)";
    const neutralB = "hsl(220, 5%, 99%)";
    const sBurst = Math.min(48, Math.round(20 + sat * 0.62));
    const sMid = Math.min(32, Math.round(11 + sat * 0.42));
    const sEdge = Math.min(18, Math.round(6 + sat * 0.28));
    return `linear-gradient(152deg, ${neutralA} 0%, hsl(${h1}, ${sEdge}%, 96%) 11%, hsl(${h2}, ${sMid}%, 93%) 28%, hsl(${h3}, ${sBurst}%, 90%) 44%, hsl(${h4}, ${sMid}%, 92.5%) 60%, hsl(${h5}, ${sEdge}%, 95%) 74%, ${neutralB} 88%, ${neutralA} 100%)`;
  }

  const neutralA = "hsl(215, 11%, 8%)";
  const neutralB = "hsl(222, 9%, 6.5%)";
  const sBurst = Math.min(58, Math.round(30 + sat * 0.72));
  const sMid = Math.min(42, Math.round(18 + sat * 0.52));
  const sEdge = Math.min(26, Math.round(10 + sat * 0.32));
  return `linear-gradient(148deg, ${neutralA} 0%, hsl(${h1}, ${sEdge}%, 9%) 10%, hsl(${h2}, ${sMid}%, 11.5%) 26%, hsl(${h3}, ${sBurst}%, 13.2%) 42%, hsl(${h4}, ${sMid}%, 11%) 58%, hsl(${h5}, ${sEdge}%, 9%) 72%, ${neutralB} 86%, ${neutralA} 100%)`;
}

function applyGradientFromTint(hex, isLight) {
  const root = document.documentElement;
  const { h, s } = hexToHsl(hex);
  root.style.setProperty(
    "--app-gradient",
    buildIridescentAppGradient(h, clamp(s, 0, 100), isLight)
  );
}

function clearCustomSendVars(root) {
  for (const p of CUSTOM_SEND_PROPS) {
    root.style.removeProperty(p);
  }
}

/**
 * @param {string} chatId
 * @returns {string}
 */
export function getStoredPresetId(chatId) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return "default";
    const map = JSON.parse(raw);
    return typeof map[chatId] === "string" ? map[chatId] : "default";
  } catch {
    return "default";
  }
}

/**
 * @param {string} chatId
 * @param {string} presetId
 */
export function setStoredPresetId(chatId, presetId) {
  let map = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) map = JSON.parse(raw);
  } catch {
    map = {};
  }
  map[chatId] = presetId;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

/**
 * @param {string} id
 * @returns {ThemePreset}
 */
export function getPreset(id) {
  return THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0];
}

/** @returns {CustomColors} */
export function getCustomColors() {
  try {
    const raw = localStorage.getItem(CUSTOM_COLORS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_COLORS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CUSTOM_COLORS, ...parsed };
  } catch {
    return { ...DEFAULT_CUSTOM_COLORS };
  }
}

/** @param {Partial<CustomColors>} partial */
export function setCustomColors(partial) {
  const next = { ...getCustomColors(), ...partial };
  localStorage.setItem(CUSTOM_COLORS_STORAGE_KEY, JSON.stringify(next));
}

export function resetCustomColorsToDefault() {
  localStorage.setItem(CUSTOM_COLORS_STORAGE_KEY, JSON.stringify({ ...DEFAULT_CUSTOM_COLORS }));
}

/**
 * Кружок-превью в модалке: металлический перелив вокруг «своего» цвета радуги.
 * @param {ThemePreset} p
 */
export function presetSwatchColor(p) {
  if (p.id === "custom") {
    return getCustomColors().accent;
  }
  const h = p.hue;
  const spread = p.id === "default" ? 18 : 32;
  const hCool = (h - spread + 360) % 360;
  const hWarm = (h + spread) % 360;
  const hDeep = (h + spread * 1.4) % 360;
  const sat = Math.min(96, Math.max(58, p.accentSat + 36));
  const satHi = Math.min(100, sat + 10);
  const satLo = Math.max(36, sat - 28);
  const Lhi = p.id === "default" ? 58 : 62;
  const Lmid = p.id === "default" ? 48 : 50;
  const Llo = p.id === "default" ? 36 : 34;
  const gloss =
    "radial-gradient(ellipse 85% 70% at 32% 22%, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.12) 28%, transparent 52%)";
  const body = `linear-gradient(132deg, hsl(${hCool}, ${satLo}%, ${Llo}%) 0%, hsl(${h}, ${satHi}%, ${Lmid}%) 38%, hsl(${hWarm}, ${sat}%, ${Lhi}%) 58%, hsl(${hDeep}, ${satLo + 6}%, ${Llo - 2}%) 100%)`;
  return `${gloss}, ${body}`;
}

export function applyCustomChatTheme() {
  const c = getCustomColors();
  const isLight = getAppTheme() === "light";
  const root = document.documentElement;
  const { h, s } = hexToHsl(c.accent);

  root.style.setProperty("--chat-accent-hue", String(Math.round(h)));
  root.style.setProperty("--chat-accent-sat", `${Math.min(75, Math.round(s))}%`);

  applyGradientFromTint(c.gradient, isLight);

  const search = mixHex(c.panel, c.composer, 0.45);

  if (isLight) {
    root.style.setProperty("--theme-sidebar-bg", lightSurface(c.panel));
    root.style.setProperty("--theme-dialog-bg", lightFeed(c.panel));
    root.style.setProperty("--theme-feed-bg", lightFeed(c.feed));
    root.style.setProperty("--theme-bubble-in", lightBubbleIn(c.bubbleIn));
    root.style.setProperty("--theme-bubble-out", lightBubbleOut(c.bubbleOut));
    root.style.setProperty("--theme-composer-bg", lightSurface(c.composer));
    root.style.setProperty("--theme-search-bg", lightSurface(search));
    root.style.setProperty("--theme-border-sidebar", borderFromPanelLight(c.panel));
    root.style.setProperty("--theme-border-subtle", borderSubtleLight(c.panel));
    root.style.setProperty("--theme-accent-dot", accentDotLight(c.accent));

    const sendL = deriveSendLight(c.accent);
    root.style.setProperty("--theme-btn-send-bg", sendL.bg);
    root.style.setProperty("--theme-btn-send-bg-hover", sendL.bgHover);
    root.style.setProperty("--theme-btn-send-fg", sendL.fg);
    root.style.setProperty("--theme-btn-send-fg-hover", sendL.fgHover);
  } else {
    root.style.setProperty("--theme-sidebar-bg", c.panel);
    root.style.setProperty("--theme-dialog-bg", c.panel);
    root.style.setProperty("--theme-feed-bg", c.feed);
    root.style.setProperty("--theme-bubble-in", c.bubbleIn);
    root.style.setProperty("--theme-bubble-out", c.bubbleOut);
    root.style.setProperty("--theme-composer-bg", c.composer);
    root.style.setProperty("--theme-search-bg", search);
    const { h: ph, s: ps } = hexToHsl(c.panel);
    root.style.setProperty("--theme-border-sidebar", hslToHex(ph, clamp(ps * 0.5, 0, 20), 20));
    root.style.setProperty("--theme-border-subtle", hslToHex(ph, clamp(ps * 0.45, 0, 18), 18));
    root.style.setProperty("--theme-accent-dot", c.accent);

    const sendD = deriveSendDark(c.accent);
    root.style.setProperty("--theme-btn-send-bg", sendD.bg);
    root.style.setProperty("--theme-btn-send-bg-hover", sendD.bgHover);
    root.style.setProperty("--theme-btn-send-fg", sendD.fg);
    root.style.setProperty("--theme-btn-send-fg-hover", sendD.fgHover);
  }

  document.body.dataset.chatTheme = "custom";

  const feedPane = document.getElementById("feed-pane");
  const dialog = document.querySelector(".dialog");
  if (feedPane) feedPane.dataset.pattern = "nodum";
  if (dialog) dialog.dataset.pattern = "nodum";

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const base = isLight ? lightSurface(c.panel) : c.panel;
    meta.setAttribute("content", base);
  }
}

/**
 * Градиент фона: нейтраль системной темы → оттенок темы чата → снова нейтраль.
 * @param {ThemePreset} p
 * @param {boolean} isLight
 */
export function applyAppGradient(p, isLight) {
  const root = document.documentElement;
  const h = p.hue;
  const sat = p.accentSat;

  if (p.id === "default") {
    if (isLight) {
      root.style.setProperty(
        "--app-gradient",
        "linear-gradient(154deg, hsl(220, 12%, 97%) 0%, hsl(198, 22%, 93.5%) 32%, hsl(215, 14%, 97%) 58%, hsl(205, 18%, 94.5%) 82%, hsl(220, 10%, 98%) 100%)"
      );
    } else {
      root.style.setProperty(
        "--app-gradient",
        "linear-gradient(150deg, hsl(215, 12%, 9%) 0%, hsl(200, 26%, 11.5%) 30%, hsl(218, 16%, 8.5%) 55%, hsl(208, 22%, 10%) 78%, hsl(212, 11%, 9%) 100%)"
      );
    }
    return;
  }

  root.style.setProperty(
    "--app-gradient",
    buildIridescentAppGradient(h, sat, isLight)
  );
}

/**
 * @param {ThemePreset} p
 */
export function applyChatTheme(p) {
  const root = document.documentElement;

  if (p.id === "custom") {
    applyCustomChatTheme();
    return;
  }

  clearCustomSendVars(root);

  const h = p.hue;
  const sat = p.accentSat;
  const isLight = getAppTheme() === "light";

  root.style.setProperty("--chat-accent-hue", String(h));
  root.style.setProperty("--chat-accent-sat", `${Math.min(75, sat)}%`);

  const sSide = Math.min(16, Math.round(7 + sat / 14));
  const sDlg = Math.min(22, Math.round(10 + sat / 8));
  const sBubbleIn = Math.min(18, Math.round(8 + sat / 12));

  applyAppGradient(p, isLight);

  if (isLight) {
    const sL = Math.min(14, sSide);
    root.style.setProperty("--theme-sidebar-bg", `hsl(${h}, ${sL}%, 96%)`);
    root.style.setProperty("--theme-dialog-bg", `hsl(${h}, ${Math.min(16, sDlg)}%, 98%)`);
    root.style.setProperty("--theme-feed-bg", `hsl(${h}, ${Math.min(12, sDlg - 2)}%, 98.5%)`);
    root.style.setProperty("--theme-search-bg", `hsl(${h}, ${Math.min(12, sSide + 2)}%, 94%)`);
    root.style.setProperty("--theme-composer-bg", `hsl(${h}, ${sSide}%, 96%)`);
    root.style.setProperty("--theme-border-sidebar", `hsl(${h}, ${sSide}%, 88%)`);
    root.style.setProperty("--theme-border-subtle", `hsl(${h}, ${Math.min(14, sSide)}%, 90%)`);
    root.style.setProperty("--theme-accent-dot", `hsl(${h}, ${Math.min(65, sat)}%, 38%)`);
    root.style.setProperty("--theme-bubble-in", `hsl(${h}, ${Math.min(14, sBubbleIn)}%, 94%)`);
    root.style.setProperty("--theme-bubble-out", `hsl(${h}, ${Math.min(24, sBubbleIn + 6)}%, 88%)`);
  } else {
    root.style.setProperty("--theme-sidebar-bg", `hsl(${h}, ${sSide}%, 12%)`);
    root.style.setProperty("--theme-dialog-bg", `hsl(${h}, ${sDlg}%, 9%)`);
    root.style.setProperty("--theme-feed-bg", `hsl(${h}, ${Math.min(20, sDlg)}%, 8%)`);
    root.style.setProperty("--theme-search-bg", `hsl(${h}, ${Math.min(18, sSide + 5)}%, 14%)`);
    root.style.setProperty("--theme-composer-bg", `hsl(${h}, ${sSide + 2}%, 11%)`);
    root.style.setProperty("--theme-border-sidebar", `hsl(${h}, ${sSide}%, 20%)`);
    root.style.setProperty("--theme-border-subtle", `hsl(${h}, ${Math.min(16, sSide)}%, 18%)`);
    root.style.setProperty("--theme-accent-dot", `hsl(${h}, ${Math.min(72, sat)}%, 52%)`);
    root.style.setProperty("--theme-bubble-in", `hsl(${h}, ${sBubbleIn}%, 14%)`);
    root.style.setProperty("--theme-bubble-out", `hsl(${h}, ${Math.min(28, sBubbleIn + 8)}%, 22%)`);
  }

  document.body.dataset.chatTheme = p.id;

  const feedPane = document.getElementById("feed-pane");
  const dialog = document.querySelector(".dialog");
  if (feedPane) feedPane.dataset.pattern = p.pattern;
  if (dialog) dialog.dataset.pattern = p.pattern;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    if (isLight) {
      meta.setAttribute("content", `hsl(${h}, ${Math.min(12, sSide)}%, 94%)`);
    } else {
      meta.setAttribute("content", `hsl(${h}, ${sSide}%, 10%)`);
    }
  }
}

/**
 * @param {string} presetId
 */
export function applyPresetById(presetId) {
  applyChatTheme(getPreset(presetId));
}

/**
 * Инициализация темы для текущего чата из storage.
 */
export function initChatTheme() {
  const id = getStoredPresetId(ACTIVE_CHAT_ID);
  applyPresetById(id);
  return id;
}
