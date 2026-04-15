import { describe, expect, it } from "vitest";
import {
  CLIPBOARD_PASTE_IMAGE_MAX_BYTES,
  looksLikePasteableImageBlob,
} from "./clipboardImage";

describe("looksLikePasteableImageBlob", () => {
  it("принимает явный image/*", () => {
    expect(
      looksLikePasteableImageBlob({ type: "image/png", size: 100 }),
    ).toBe(true);
  });

  it("принимает пустой MIME (типичный paste скрина)", () => {
    expect(looksLikePasteableImageBlob({ type: "", size: 1024 })).toBe(true);
  });

  it("принимает application/octet-stream", () => {
    expect(
      looksLikePasteableImageBlob({
        type: "application/octet-stream",
        size: 2048,
      }),
    ).toBe(true);
  });

  it("отклоняет не-изображения с явным типом", () => {
    expect(
      looksLikePasteableImageBlob({ type: "application/pdf", size: 100 }),
    ).toBe(false);
  });

  it("отклоняет нулевой размер", () => {
    expect(looksLikePasteableImageBlob({ type: "image/png", size: 0 })).toBe(
      false,
    );
  });

  it("отклоняет слишком большой кандидат", () => {
    expect(
      looksLikePasteableImageBlob({
        type: "image/png",
        size: CLIPBOARD_PASTE_IMAGE_MAX_BYTES + 1,
      }),
    ).toBe(false);
  });
});
