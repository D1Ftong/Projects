import { type RefObject, useEffect, useRef } from 'react';

const EDGE_PX = 32;
const CLOSE_FRAC = 0.22;
/** px/ms — быстрый жест вправо закрывает чат */
const FLING_VX = 0.45;

function swipeAllowedTarget(dialog: HTMLElement, target: EventTarget | null, clientX: number): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('.composer')) return false;
  if (target.closest('.btn-back')) return false;
  if (target.closest('.dialog-header-actions')) return false;
  if (target.closest('a[href]')) return false;
      if (
        target.closest(
          'input, textarea, select, label, [contenteditable="true"]',
        )
      )
        return false;
  const r = dialog.getBoundingClientRect();
  const localX = clientX - r.left;
  const fromEdge = localX < EDGE_PX;
  const inHeader = !!target.closest('.dialog-header');
  const inFeedPane = !!target.closest('.feed-pane');
  if (fromEdge || inHeader) return true;
  /* Вся область ленты (включая ul.feed): горизонтальный жест закрывает чат; вертикальный скролл — в pointermove. */
  if (inFeedPane) return true;
  return false;
}

/**
 * Жест «назад» как в Telegram: свайп вправо от левого края, из шапки или из окна сообщений.
 * На ленте вертикальный скролл сохраняем: при старте из ul.feed отменяем, если преобладает движение по Y.
 */
export function useNarrowDialogSwipe(opts: {
  enabled: boolean;
  dialogOpen: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  onRequestClose: () => void;
}) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const session = useRef({
    tracking: false,
    decided: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startInFeedUl: false,
    lastX: 0,
    lastT: 0,
    vx: 0,
  });

  useEffect(() => {
    const dialog = opts.dialogRef.current;
    if (!opts.enabled || !dialog) return;

    const layout = dialog.closest('.layout');

    const endDragUi = () => {
      dialog.style.removeProperty('transform');
      dialog.style.removeProperty('will-change');
      layout?.classList.remove('layout--narrow-drag');
    };

    const onPointerDown = (e: PointerEvent) => {
      const o = optsRef.current;
      if (!o.dialogOpen) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!swipeAllowedTarget(dialog, e.target, e.clientX)) return;

      const s = session.current;
      s.tracking = true;
      s.decided = false;
      s.dragging = false;
      s.pointerId = e.pointerId;
      s.startX = e.clientX;
      s.startY = e.clientY;
      s.startInFeedUl = !!(e.target instanceof Element && e.target.closest('ul.feed'));
      s.lastX = e.clientX;
      s.lastT = performance.now();
      s.vx = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      const o = optsRef.current;
      const s = session.current;
      if (!s.tracking || e.pointerId !== s.pointerId) return;

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;

      if (!s.decided) {
        if (dx * dx + dy * dy < 49) return;
        if (dx < -6) {
          s.tracking = false;
          return;
        }
        if (s.startInFeedUl && Math.abs(dy) > Math.abs(dx)) {
          s.tracking = false;
          return;
        }
        s.decided = true;
        s.dragging = true;
        layout?.classList.add('layout--narrow-drag');
        dialog.style.willChange = 'transform';
        try {
          dialog.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }

      if (!s.dragging || !o.dialogOpen) return;

      const px = Math.max(0, dx);
      dialog.style.transform = `translateX(${px}px)`;

      const now = performance.now();
      const dt = Math.max(1, now - s.lastT);
      s.vx = (e.clientX - s.lastX) / dt;
      s.lastX = e.clientX;
      s.lastT = now;

      if (e.cancelable) e.preventDefault();
    };

    const finish = (e: PointerEvent) => {
      const o = optsRef.current;
      const s = session.current;
      if (!s.tracking || e.pointerId !== s.pointerId) return;
      s.tracking = false;

      if (s.dragging) {
        try {
          dialog.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        const w = dialog.getBoundingClientRect().width || 1;
        const dx = Math.max(0, e.clientX - s.startX);
        const shouldClose = dx > w * CLOSE_FRAC || s.vx > FLING_VX;
        if (shouldClose && o.dialogOpen) {
          endDragUi();
          o.onRequestClose();
        } else {
          layout?.classList.remove('layout--narrow-drag');
          dialog.style.willChange = 'transform';
          dialog.style.transform = 'translateX(0)';
          let cleaned = false;
          const cleanupSpring = () => {
            if (cleaned) return;
            cleaned = true;
            dialog.removeEventListener('transitionend', onTransEnd);
            dialog.style.removeProperty('transform');
            dialog.style.removeProperty('will-change');
          };
          const onTransEnd = (ev: TransitionEvent) => {
            if (ev.propertyName !== 'transform') return;
            cleanupSpring();
          };
          dialog.addEventListener('transitionend', onTransEnd);
          window.setTimeout(cleanupSpring, 320);
        }
      }

      s.dragging = false;
      s.decided = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointermove', onPointerMove, { passive: false });
    dialog.addEventListener('pointerup', finish);
    dialog.addEventListener('pointercancel', finish);

    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointermove', onPointerMove);
      dialog.removeEventListener('pointerup', finish);
      dialog.removeEventListener('pointercancel', finish);
      endDragUi();
    };
  }, [opts.enabled, opts.dialogOpen, opts.dialogRef, opts.onRequestClose]);
}
