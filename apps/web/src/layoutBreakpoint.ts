/**
 * Единый порог макета: мобильный ≤904px, десктоп ≥905px.
 * Синхронизировать с @media в app-ui.css (избегаем неоднозначности на границе ширины).
 */
export const LAYOUT_MOBILE_MAX_PX = 904;

/** `matchMedia` для узкой вёрстки (совпадает с max-width в CSS). */
export const layoutNarrowMediaQuery = `(max-width: ${LAYOUT_MOBILE_MAX_PX}px)`;

/** Десктоп / двухколоночный режим. */
export const layoutWideMediaQuery = `(min-width: ${LAYOUT_MOBILE_MAX_PX + 1}px)`;
