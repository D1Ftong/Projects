import { useEffect, useState } from 'react';

const STORAGE_KEY = 'nodum-ios-a2hs-dismissed';

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ в режиме «сайт для Mac»
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

/**
 * Подсказка для Safari на iPhone/iPad: добавить сайт на экран «Домой».
 * Нативного API установки PWA в iOS нет — только инструкция и manifest для режима standalone после добавления.
 */
export function IosAddToHomePrompt() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isIosDevice() || isStandaloneDisplay()) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') return;
    } catch {
      /* приватный режим и т.п. */
    }
    setVisible(true);
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      className="ios-a2hs"
      role="dialog"
      aria-modal="false"
      aria-labelledby="ios-a2hs-title"
    >
      <div className="ios-a2hs__inner">
        <div className="ios-a2hs__text">
          <strong id="ios-a2hs-title">Добавьте Nodum на экран «Домой»</strong>
          <p className="ios-a2hs__hint">
            Нажмите кнопку «Поделиться»{' '}
            <span className="ios-a2hs__share-ico" aria-hidden>
              ⎋
            </span>{' '}
            внизу Safari, затем «На экран «Домой»». Так приложение откроется без адресной строки.
          </p>
        </div>
        <button type="button" className="ios-a2hs__close" onClick={dismiss} aria-label="Закрыть подсказку">
          ×
        </button>
      </div>
    </div>
  );
}
