import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent,
  type ClipboardEvent,
} from "react";
import { firstImageFileFromClipboard } from "../utils/clipboardImage";

type Props = {
  id: string;
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  /** На десктопе — textarea; на узком экране — contenteditable (меньше шанс панели Prev/Done в iOS Safari). */
  useTextarea: boolean;
  onFocus?: () => void;
  /** Скрин из буфера (Win+Shift+S, Cmd+Ctrl+Shift+4 и т.д.) — обрабатываем отдельно от текста. */
  onPasteImageFile?: (file: File) => void | Promise<void>;
};

/**
 * Поле ввода сообщения: на мобильном — contenteditable (обход iOS form accessory bar у textarea),
 * на широком — обычный textarea.
 */
export function ComposerField({
  id,
  value,
  onChange,
  onSend,
  placeholder,
  useTextarea,
  onFocus,
  onPasteImageFile,
}: Props) {
  const ceRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);

  /** Синхронизация внешнего value (очистка после отправки и т.д.) */
  useEffect(() => {
    if (useTextarea) return;
    const el = ceRef.current;
    if (!el) return;
    if (el.innerText !== value) {
      el.innerText = value;
    }
  }, [value, useTextarea]);

  const handleCeInput = useCallback(() => {
    const el = ceRef.current;
    if (!el) return;
    onChange(el.innerText.replace(/\u00a0/g, " "));
  }, [onChange]);

  const handleCeKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "Enter") return;
      if (e.shiftKey) return;
      if (composingRef.current || e.nativeEvent.isComposing) return;
      e.preventDefault();
      onSend();
    },
    [onSend],
  );

  const handlePasteCe = useCallback(
    (e: ClipboardEvent<HTMLDivElement>) => {
      const imgFile = firstImageFileFromClipboard(e);
      if (imgFile && onPasteImageFile) {
        e.preventDefault();
        void Promise.resolve(onPasteImageFile(imgFile));
        return;
      }
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      const sel = window.getSelection();
      if (!sel?.rangeCount) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      const el = ceRef.current;
      if (el) {
        onChange(el.innerText.replace(/\u00a0/g, " "));
      }
    },
    [onChange, onPasteImageFile],
  );

  const handlePasteTextarea = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      const imgFile = firstImageFileFromClipboard(e);
      if (imgFile && onPasteImageFile) {
        e.preventDefault();
        void Promise.resolve(onPasteImageFile(imgFile));
      }
    },
    [onPasteImageFile],
  );

  if (useTextarea) {
    return (
      <textarea
        id={id}
        className="composer-input"
        placeholder={placeholder}
        rows={1}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        inputMode="text"
        value={value}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey) return;
          if (
            "isComposing" in e.nativeEvent &&
            e.nativeEvent.isComposing
          )
            return;
          if (e.keyCode === 229) return;
          e.preventDefault();
          onSend();
        }}
        onPaste={handlePasteTextarea}
      />
    );
  }

  return (
    <div
      ref={ceRef}
      id={id}
      className="composer-input composer-input--contenteditable"
      role="textbox"
      aria-multiline="true"
      aria-placeholder={placeholder}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      /* меньше конфликтов с менеджерами паролей / автозаполнением — лишние панели над клавиатурой */
      data-1p-ignore=""
      data-lpignore="true"
      data-form-type="other"
      onFocus={() => onFocus?.()}
      onInput={handleCeInput}
      onKeyDown={handleCeKeyDown}
      onPaste={handlePasteCe}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
        handleCeInput();
      }}
    />
  );
}
