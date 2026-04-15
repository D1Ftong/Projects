import { type RefObject, useEffect, useRef, useState } from 'react';

const PULL_THRESHOLD_PX = 56;
const MAX_PULL_PX = 92;

/**
 * Pull-to-refresh для скроллируемого списка чатов (мобильный сайдбар).
 * Только при scrollTop ≈ 0 и преобладающем движении вниз.
 */
export function useChatListPullRefresh(opts: {
  scrollElRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  /** Смена вида (sidebar/dialog) — переподписка, когда ref уже на DOM. */
  layoutView?: "sidebar" | "dialog";
  onRefresh: () => Promise<void>;
}) {
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const optsRef = useRef(opts);
  const refreshingRef = useRef(false);
  const pullAmountRef = useRef(0);
  optsRef.current = opts;
  refreshingRef.current = refreshing;

  useEffect(() => {
    const el = opts.scrollElRef.current;
    if (!el || !opts.enabled) {
      pullAmountRef.current = 0;
      setPullPx(0);
      return;
    }

    let ptrId = -1;
    let startY = 0;
    let startX = 0;
    let tracking = false;
    let pulling = false;
    let raf = 0;

    const setPullVisual = (px: number) => {
      pullAmountRef.current = px;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setPullPx(px);
        raf = 0;
      });
    };

    const reset = () => {
      tracking = false;
      pulling = false;
      ptrId = -1;
      pullAmountRef.current = 0;
      setPullVisual(0);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (refreshingRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (el.scrollTop > 2) return;
      ptrId = e.pointerId;
      startY = e.clientY;
      startX = e.clientX;
      tracking = true;
      pulling = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!tracking || e.pointerId !== ptrId) return;
      if (refreshingRef.current) {
        reset();
        return;
      }
      if (el.scrollTop > 2) {
        reset();
        return;
      }

      const dy = e.clientY - startY;
      const dx = e.clientX - startX;

      if (!pulling) {
        if (dy * dy + dx * dx < 36) return;
        if (dy < 6) {
          tracking = false;
          return;
        }
        if (Math.abs(dx) > dy * 0.75) {
          tracking = false;
          return;
        }
        pulling = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }

      if (!pulling) return;
      const pull = Math.max(0, Math.min(MAX_PULL_PX, dy * 0.5));
      setPullVisual(pull);
      if (e.cancelable && pull > 0) e.preventDefault();
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId !== ptrId) return;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      const wasPulling = pulling;
      const amount = pullAmountRef.current;
      pulling = false;
      tracking = false;
      ptrId = -1;

      if (!wasPulling) return;

      setPullVisual(0);

      if (amount >= PULL_THRESHOLD_PX && !refreshingRef.current) {
        setRefreshing(true);
        refreshingRef.current = true;
        void (async () => {
          try {
            await optsRef.current.onRefresh();
          } finally {
            refreshingRef.current = false;
            setRefreshing(false);
          }
        })();
      }
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove, { passive: false });
    el.addEventListener('pointerup', onPointerEnd);
    el.addEventListener('pointercancel', onPointerEnd);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerEnd);
      el.removeEventListener('pointercancel', onPointerEnd);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [opts.enabled, opts.scrollElRef, opts.layoutView]);

  return { pullPx, refreshing };
}
