import { useEffect } from 'react';
import { layoutNarrowMediaQuery } from '../layoutBreakpoint';

function isTextEditingField(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const t = (el as HTMLInputElement).type;
    if (
      t === 'button' ||
      t === 'submit' ||
      t === 'reset' ||
      t === 'checkbox' ||
      t === 'radio' ||
      t === 'file'
    ) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Visual Viewport (как в Telegram): при клавиатуре на телефоне высота «экрана приложения»
 * совпадает с видимой областью, а не с перекрытым layout viewport.
 *
 * Firefox / Fennec: после закрытия клавиатуры vv.height иногда «залипает» меньше innerHeight —
 * без нормализации ломается вся вёрстка (в т.ч. горизонтально) и не восстанавливается после диалога.
 */
export function useVisualViewportCss() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    const appRoot = document.getElementById('root');
    root.classList.add('vv-polyfill');
    const isIos =
      typeof navigator !== 'undefined' && /iP(hone|ad|od)/i.test(navigator.userAgent);
    const isStandalone =
      (typeof navigator !== 'undefined' &&
        'standalone' in navigator &&
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone)) ||
      window.matchMedia('(display-mode: standalone)').matches;
    /**
     * В обычном мобильном браузере pinned-root = источник сдвигов/масштаба при адресной строке и клавиатуре.
     * Фиксированный root оставляем только для PWA/standalone.
     */
    const pinRootToViewport = isStandalone;
    root.classList.toggle('vv-pinned', pinRootToViewport);

    const apply = () => {
      const innerH = window.innerHeight;
      const innerW = window.innerWidth;

      let h = Math.max(1, Math.round(vv.height));
      let top = Math.max(0, Math.round(vv.offsetTop));
      let left = Math.max(0, Math.round(vv.offsetLeft));
      let w = Math.round(vv.width);

      const editing = isTextEditingField(document.activeElement);

      /**
       * Firefox (Gecko / Fennec) и Firefox на iOS (FxiOS, WebKit): после клавиатуры vv часто
       * «залипает». Не распространяем на Chrome/Android — там другой жизненный цикл IME.
       */
      const isFirefoxEngine =
        typeof (window as Window & { mozInnerScreenX?: number }).mozInnerScreenX ===
        'number';
      const isFirefoxIos =
        typeof navigator !== 'undefined' && /FxiOS/i.test(navigator.userAgent);
      const useFirefoxVvRecovery = isFirefoxEngine || isFirefoxIos;
      const useStrongVvRecovery = useFirefoxVvRecovery || (isIos && isStandalone);

      if (
        useStrongVvRecovery &&
        !editing &&
        innerH > 0 &&
        h < innerH - 64
      ) {
        h = innerH;
        top = 0;
      }
      if (
        useStrongVvRecovery &&
        !editing &&
        innerW > 0 &&
        w > 0 &&
        Math.abs(w - innerW) > 8
      ) {
        w = innerW;
        left = 0;
      }

      /* Клавиатура закрыта / vv совпал с layout — выравниваем, чтобы не копить погрешность. */
      if (innerH > 0 && h >= innerH - 56 && top <= 20) {
        h = innerH;
        top = 0;
      }
      if (innerW > 0 && w > 0 && w >= innerW - 12 && left <= 12) {
        w = innerW;
        left = 0;
      }

      // В браузере используем layout viewport (innerHeight) как более стабильную базу.
      if (!pinRootToViewport) {
        h = innerH;
        top = 0;
        w = innerW;
        left = 0;
      }
      root.style.setProperty('--app-vvh', `${h}px`);
      root.style.setProperty('--vv-offset-top', '0px');
      /* Не пробрасываем vv.offsetLeft в layout — ломает ширину на iOS (см. app-ui.css). */
      root.style.setProperty('--vv-offset-left', '0px');
      root.style.setProperty('--app-vvw', `${Math.max(1, innerW)}px`);

      /** Эвристика «клавиатура / панель перекрыла низ» — поджать отступ композера к низу видимой области. */
      const heightDelta = innerH > 0 ? innerH - h : 0;
      const keyboardLikely =
        editing &&
        (heightDelta > 110 ||
          top > 24 ||
          (innerH > 0 && h / innerH < 0.78));
      root.classList.toggle('vv-keyboard', keyboardLikely);

      /**
       * На узком экране высоту и смещение задаёт CSS (#root position:fixed + top/height).
       * Не дублируем height на html — иначе на iOS PWA (домашний экран) двоится поведение
       * с клавиатурой и полосой над полем ввода.
       */
      const narrow = window.matchMedia(layoutNarrowMediaQuery).matches;
      if (narrow) {
        root.style.width = '100%';
        root.style.maxWidth = '100%';
        if (appRoot) {
          appRoot.style.removeProperty('height');
          appRoot.style.removeProperty('minHeight');
          appRoot.style.removeProperty('maxHeight');
          appRoot.style.width = '100%';
          appRoot.style.maxWidth = '100%';
        }
      } else {
        root.style.removeProperty('width');
        root.style.removeProperty('maxWidth');
        if (appRoot) {
          appRoot.style.removeProperty('width');
          appRoot.style.removeProperty('maxWidth');
        }
      }

      if (narrow) {
        /* iOS / Chromium: не даём «ехать» layout viewport — только лента чата скроллится. */
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }

      window.dispatchEvent(new CustomEvent('nodum-vv-changed'));
    };

    /**
     * Fallback #1: жёсткий reset viewport-переменных из layout viewport.
     * Используем при возврате в sidebar и как аварийное восстановление.
     */
    const hardResetToInnerViewport = () => {
      const innerH = Math.max(1, window.innerHeight);
      const innerW = Math.max(1, window.innerWidth);
      root.style.setProperty('--app-vvh', `${innerH}px`);
      root.style.setProperty('--app-vvw', `${innerW}px`);
      root.style.setProperty('--vv-offset-top', '0px');
      root.style.setProperty('--vv-offset-left', '0px');
      root.classList.remove('vv-keyboard');
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      window.dispatchEvent(new CustomEvent('nodum-vv-changed'));
    };

    if (
      typeof navigator !== 'undefined' &&
      'virtualKeyboard' in navigator &&
      (
        navigator as Navigator & {
          virtualKeyboard?: { overlaysContent?: boolean };
        }
      ).virtualKeyboard
    ) {
      try {
        (
          navigator as Navigator & {
            virtualKeyboard: { overlaysContent: boolean };
          }
        ).virtualKeyboard.overlaysContent = true;
      } catch {
        /* ignore */
      }
    }

    const onWindowScroll = () => {
      if (!window.matchMedia(layoutNarrowMediaQuery).matches) return;
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };

    /** Gecko: после blur клавиатура ещё анимируется — несколько проходов apply. */
    let focusRecoverTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRecover = () => {
      if (focusRecoverTimer != null) clearTimeout(focusRecoverTimer);
      const run = () => {
        apply();
        requestAnimationFrame(apply);
      };
      run();
      focusRecoverTimer = setTimeout(() => {
        focusRecoverTimer = null;
        run();
      }, 100);
      setTimeout(run, 260);
    };

    const onFocusOut = () => {
      scheduleRecover();
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) scheduleRecover();
    };

    const onOrientationChange = () => {
      setTimeout(() => scheduleRecover(), 80);
    };

    /**
     * Fallback #2: явный сигнал от UI (layoutView === sidebar),
     * когда клавиатуры быть не должно — принудительно возвращаем геометрию.
     */
    const onSidebarMode = () => {
      hardResetToInnerViewport();
      requestAnimationFrame(hardResetToInnerViewport);
      setTimeout(hardResetToInnerViewport, 120);
    };

    /**
     * Fallback #3: watchdog на случай "залипания" vv после клавиатуры.
     * Если нет фокуса в поле ввода, а vv заметно меньше окна — восстанавливаем.
     */
    let watchdogTimer: ReturnType<typeof setInterval> | null = null;
    const startWatchdog = () => {
      if (watchdogTimer != null) return;
      watchdogTimer = setInterval(() => {
        const narrow = window.matchMedia(layoutNarrowMediaQuery).matches;
        if (!narrow) return;
        const editing = isTextEditingField(document.activeElement);
        if (editing) return;
        const ih = window.innerHeight;
        const vh = Math.round(window.visualViewport?.height ?? ih);
        if (ih > 0 && vh < ih - 72) {
          hardResetToInnerViewport();
        }
      }, 900);
    };
    const stopWatchdog = () => {
      if (watchdogTimer == null) return;
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleRecover();
        startWatchdog();
      } else {
        stopWatchdog();
      }
    };

    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    window.addEventListener('resize', apply);
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    document.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('orientationchange', onOrientationChange);
    window.addEventListener('nodum-layout-sidebar', onSidebarMode as EventListener);
    document.addEventListener('visibilitychange', onVisibility);
    startWatchdog();

    return () => {
      if (focusRecoverTimer != null) clearTimeout(focusRecoverTimer);
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
      window.removeEventListener('resize', apply);
      window.removeEventListener('scroll', onWindowScroll);
      document.removeEventListener('focusout', onFocusOut, true);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('nodum-layout-sidebar', onSidebarMode as EventListener);
      document.removeEventListener('visibilitychange', onVisibility);
      stopWatchdog();
      root.classList.remove('vv-polyfill');
      root.classList.remove('vv-pinned');
      root.classList.remove('vv-keyboard');
      root.style.removeProperty('--app-vvh');
      root.style.removeProperty('--vv-offset-top');
      root.style.removeProperty('--vv-offset-left');
      root.style.removeProperty('--app-vvw');
      root.style.removeProperty('height');
      root.style.removeProperty('width');
      root.style.removeProperty('maxWidth');
      if (appRoot) {
        appRoot.style.removeProperty('height');
        appRoot.style.removeProperty('minHeight');
        appRoot.style.removeProperty('maxHeight');
        appRoot.style.removeProperty('width');
        appRoot.style.removeProperty('maxWidth');
      }
    };
  }, []);
}
