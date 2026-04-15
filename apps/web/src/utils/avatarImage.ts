/** Готовит JPEG data URL для аватара (макс. сторона, сжатие). */
export async function processAvatarFile(
  file: File,
  maxSide = 512,
  quality = 0.82,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Выберите файл изображения");
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("Файл слишком большой (макс. 12 МБ)");
  }
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Не удалось прочитать изображение"));
      el.src = blobUrl;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w < 1 || h < 1) {
      throw new Error("Некорректное изображение");
    }
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Не удалось обработать изображение");
    ctx.drawImage(img, 0, 0, cw, ch);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > 550_000) {
      throw new Error("После сжатия фото всё ещё слишком большое");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * Сжатие для вложений в чат (скрин / галерея).
 * В ленте показываем ~200×200 (CSS), здесь — умеренный размер пикселей, чтобы data URL
 * стабильно проходил POST и не затирался при merge.
 *
 * Декодирование: сначала `createImageBitmap` (лучше покрытие форматов в современных браузерах),
 * при ошибке — `Image` + object URL. Так отсекаются «кандидаты» с неверным MIME из буфера.
 */
export async function processChatImageFile(
  file: File,
  maxSide = 720,
  quality = 0.82,
): Promise<string> {
  if (
    file.type &&
    !file.type.startsWith("image/") &&
    file.type !== "application/octet-stream"
  ) {
    throw new Error("Выберите файл изображения");
  }
  if (file.size > 16 * 1024 * 1024) {
    throw new Error("Файл слишком большой (макс. 16 МБ)");
  }

  let bitmap: ImageBitmap | null = null;
  let blobUrl: string | null = null;

  try {
    const raster = await (async (): Promise<{
      source: CanvasImageSource;
      w: number;
      h: number;
      bitmap: ImageBitmap | null;
    }> => {
      if (typeof createImageBitmap === "function") {
        try {
          const b = await createImageBitmap(file);
          const bw = b.width;
          const bh = b.height;
          if (bw >= 1 && bh >= 1) {
            return { source: b, w: bw, h: bh, bitmap: b };
          }
          b.close();
        } catch {
          /* Image() ниже */
        }
      }
      const url = URL.createObjectURL(file);
      blobUrl = url;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Не удалось прочитать изображение"));
        el.src = url;
      });
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (iw < 1 || ih < 1) {
        throw new Error("Некорректное изображение");
      }
      return { source: img, w: iw, h: ih, bitmap: null };
    })();

    bitmap = raster.bitmap;
    const { w, h, source } = raster;

    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Не удалось обработать изображение");
    ctx.drawImage(source, 0, 0, cw, ch);

    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        /* ignore */
      }
      bitmap = null;
    }

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > 580_000) {
      throw new Error(
        "После сжатия фото всё ещё слишком большое. Попробуйте другое изображение.",
      );
    }
    return dataUrl;
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        /* ignore */
      }
    }
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
}
