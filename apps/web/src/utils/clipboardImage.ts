/**
 * Вставка изображения из буфера обмена (Paste).
 *
 * **Два уровня проверки (это не «костыль», а отражение спецификации и ОС):**
 * 1. **Отбор кандидата** — `DataTransfer` / `File` из вставки часто приходит с пустым `type`,
 *    `application/octet-stream` или только в `items[]` без `files[]` (Chrome, Firefox, Safari
 *    ведут себя по-разному; скриншоты Win/macOS не обязаны выставлять `image/*`).
 * 2. **Истинная валидация** — декодирование в `processChatImageFile` (`createImageBitmap` / `Image`);
 *    если пиксели не читаются, пользователь получает осмысленную ошибку, а не тихий сбой.
 *
 * Никакой клиентский код не может «гарантировать 100%» всех комбинаций ОС+браузер+источник
 * буфера; целевой уровень — корректно обрабатывать типичные сценарии (скрин, копия из браузера,
 * копия из редактора) и безопасно отклонять не-изображения после decode.
 */

/** Верхняя граница размера кандидата до декодирования (защита от мусора в буфере). */
export const CLIPBOARD_PASTE_IMAGE_MAX_BYTES = 48 * 1024 * 1024;

/**
 * Можно ли считать blob кандидатом на изображение из paste до декодирования.
 * Ложные срабатывания возможны по размеру для octet-stream; их отсекает decode.
 */
export function looksLikePasteableImageBlob(blob: Pick<Blob, "type" | "size">): boolean {
  if (blob.size <= 0 || blob.size > CLIPBOARD_PASTE_IMAGE_MAX_BYTES) return false;
  if (blob.type.startsWith("image/")) return true;
  if (blob.type === "" || blob.type === "application/octet-stream") return true;
  return false;
}

/** MIME у `DataTransferItem` при вставке файла из буфера (часто пустой для скринов). */
function itemTypeMayBeClipboardImage(itemType: string): boolean {
  return (
    itemType.startsWith("image/") ||
    itemType === "" ||
    itemType === "application/octet-stream"
  );
}

/**
 * Первый подходящий `File` из события вставки, если пользователь вставил картинку/скрин.
 */
export function firstImageFileFromClipboard(e: ClipboardEvent): File | null {
  const cd = e.clipboardData;
  if (!cd) return null;

  const { files } = cd;
  if (files && files.length > 0) {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (looksLikePasteableImageBlob(f)) return f;
    }
  }

  const { items } = cd;
  if (!items) return null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind !== "file") continue;
    if (!itemTypeMayBeClipboardImage(item.type)) continue;
    const f = item.getAsFile();
    if (f && looksLikePasteableImageBlob(f)) return f;
  }

  return null;
}
