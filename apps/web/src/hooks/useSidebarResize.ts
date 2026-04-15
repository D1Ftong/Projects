import { useCallback, useEffect, useRef, useState } from 'react';
import { layoutWideMediaQuery } from '../layoutBreakpoint';

const STORAGE_KEY = 'nodum.sidebarWidthPx';

/** Минимум — режим «только аватары» (~как Telegram); не поднимать сильно — ломает колонку. */
export const SIDEBAR_WIDTH_MIN = 64;
export const SIDEBAR_WIDTH_MAX = 560;
export const SIDEBAR_WIDTH_DEFAULT = 320;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function readStoredWidth(): number {
  if (typeof window === 'undefined') return SIDEBAR_WIDTH_DEFAULT;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SIDEBAR_WIDTH_DEFAULT;
    const n = parseInt(raw, 10);
    if (Number.isNaN(n)) return SIDEBAR_WIDTH_DEFAULT;
    return clamp(n, SIDEBAR_WIDTH_MIN, SIDEBAR_WIDTH_MAX);
  } catch {
    return SIDEBAR_WIDTH_DEFAULT;
  }
}

function maxWidthForViewport(): number {
  if (typeof window === 'undefined') return SIDEBAR_WIDTH_MAX;
  return Math.min(SIDEBAR_WIDTH_MAX, Math.floor(window.innerWidth * 0.88));
}

export function useSidebarResize() {
  const [sidebarWidthPx, setSidebarWidthPx] = useState(readStoredWidth);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(SIDEBAR_WIDTH_DEFAULT);

  const persist = useCallback((w: number) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(w));
    } catch {
      /* ignore */
    }
  }, []);

  const applyClampedWidth = useCallback(
    (w: number) => {
      const max = maxWidthForViewport();
      const next = clamp(w, SIDEBAR_WIDTH_MIN, max);
      setSidebarWidthPx(next);
      return next;
    },
    []
  );

  useEffect(() => {
    const onResize = () => {
      setSidebarWidthPx((prev) => clamp(prev, SIDEBAR_WIDTH_MIN, maxWidthForViewport()));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const onResizerPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const el = e.currentTarget as HTMLElement;
      el.setPointerCapture(e.pointerId);
      draggingRef.current = true;
      startXRef.current = e.clientX;
      startWidthRef.current = sidebarWidthPx;
    },
    [sidebarWidthPx]
  );

  const onResizerPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - startXRef.current;
      applyClampedWidth(startWidthRef.current + dx);
    },
    [applyClampedWidth]
  );

  const onResizerPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      setSidebarWidthPx((prev) => {
        persist(prev);
        return prev;
      });
    },
    [persist]
  );

  const onResizerLostCapture = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setSidebarWidthPx((prev) => {
      persist(prev);
      return prev;
    });
  }, [persist]);

  return {
    sidebarWidthPx,
    onResizerPointerDown,
    onResizerPointerMove,
    onResizerPointerUp,
    onResizerLostCapture,
  };
}

/** Сетка «десктоп / мобильный» совпадает с @media в app-ui.css (min-width: 905px). */
export function useWideDesktopLayout(): boolean {
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(layoutWideMediaQuery).matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia(layoutWideMediaQuery);
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return wide;
}
