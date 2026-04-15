import {
  useLayoutEffect,
  useRef,
  useState,
  type ElementType,
  type HTMLAttributes,
} from 'react';

function truncateByWords(text: string, availWidth: number, measure: HTMLSpanElement): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (availWidth <= 0) return text;

  const fits = (s: string) => {
    measure.textContent = s;
    return measure.scrollWidth <= availWidth + 0.5;
  };

  const full = words.join(' ');
  if (fits(full)) return full;

  for (let n = words.length - 1; n >= 1; n--) {
    const candidate = `${words.slice(0, n).join(' ')}…`;
    if (fits(candidate)) return candidate;
  }

  const w0 = words[0];
  if (fits(w0)) return w0;

  if (w0.length <= 1) return '…';
  let lo = 1;
  let hi = w0.length;
  let best = '…';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const cand = `${w0.slice(0, mid)}…`;
    measure.textContent = cand;
    if (measure.scrollWidth <= availWidth + 0.5) {
      best = cand;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

type FitWordsTextProps = {
  text: string;
  /** Полное имя во всплывающей подсказке */
  title?: string;
  as?: ElementType;
} & HTMLAttributes<HTMLElement>;

/**
 * Одна строка: обрезка по целым словам с «…» (без посимвольного ellipsis в CSS).
 * Для одного слишком длинного слова — укорочение с «…» по ширине (редкий случай).
 */
export function FitWordsText({
  text,
  title,
  as: Tag = 'span',
  className = '',
  ...rest
}: FitWordsTextProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState(text);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const run = () => {
      const cs = getComputedStyle(container);
      measure.style.font = cs.font;
      measure.style.fontSize = cs.fontSize;
      measure.style.fontWeight = cs.fontWeight;
      measure.style.fontFamily = cs.fontFamily;
      measure.style.letterSpacing = cs.letterSpacing;
      measure.style.fontVariantNumeric = cs.fontVariantNumeric;
      measure.style.whiteSpace = 'nowrap';

      const w = container.clientWidth;
      if (w <= 0) {
        setDisplay(text);
        return;
      }
      setDisplay(truncateByWords(text, w, measure));
    };

    const ro = new ResizeObserver(run);
    ro.observe(container);
    run();
    return () => ro.disconnect();
  }, [text]);

  const mergedClass = [className || '', 'fit-words'].filter(Boolean).join(' ').trim();

  return (
    <Tag
      ref={containerRef as never}
      className={mergedClass || undefined}
      title={title ?? text}
      {...rest}
    >
      <span
        ref={measureRef}
        className="fit-words-measure"
        aria-hidden
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      />
      {display}
    </Tag>
  );
}
