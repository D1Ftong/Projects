import { useEffect, useMemo, useRef } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type Platform = "ios" | "android" | "other";

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  if (isAndroid) return "android";
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isIpadDesktopUa =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (isIos || isIpadDesktopUa) return "ios";
  return "other";
}

function readUrlEnv(name: string): string {
  const v = import.meta.env[name as keyof ImportMetaEnv];
  return typeof v === "string" ? v.trim() : "";
}

export function AppInstallDialog({ open, onOpenChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const platform = useMemo(detectPlatform, []);
  const androidUrl = readUrlEnv("VITE_DOWNLOAD_ANDROID_URL");
  const iosUrl = readUrlEnv("VITE_DOWNLOAD_IOS_URL");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  const close = () => onOpenChange(false);
  const title =
    platform === "ios"
      ? "Установка на iPhone"
      : platform === "android"
        ? "Установка на Android"
        : "Установка приложения";
  const subtitle =
    platform === "ios"
      ? "iPhone не устанавливает APK. Используйте TestFlight или ссылку iOS."
      : platform === "android"
        ? "На Android можно скачать и установить APK прямо из веб-версии."
        : "Выберите платформу для установки приложения.";

  return (
    <dialog
      ref={ref}
      className="install-dialog"
      aria-labelledby="install-dialog-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="install-dialog__panel" onClick={(e) => e.stopPropagation()}>
        <header className="install-dialog__head">
          <h2 className="install-dialog__title" id="install-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="install-dialog__close"
            aria-label="Закрыть"
            onClick={close}
          >
            ×
          </button>
        </header>
        <p className="install-dialog__subtitle">{subtitle}</p>
        <div className="install-dialog__actions">
          <a
            className={
              "install-dialog__action install-dialog__action--primary" +
              (iosUrl ? "" : " install-dialog__action--disabled")
            }
            href={iosUrl || undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!iosUrl}
            onClick={(e) => {
              if (!iosUrl) {
                e.preventDefault();
                return;
              }
              close();
            }}
          >
            iPhone (TestFlight)
          </a>
          <a
            className={
              "install-dialog__action" +
              (androidUrl ? "" : " install-dialog__action--disabled")
            }
            href={androidUrl || undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!androidUrl}
            onClick={(e) => {
              if (!androidUrl) {
                e.preventDefault();
                return;
              }
              close();
            }}
          >
            Android (APK)
          </a>
        </div>
        <p className="install-dialog__hint">
          Настройте ссылки через переменные окружения:
          <code>VITE_DOWNLOAD_IOS_URL</code> и
          <code>VITE_DOWNLOAD_ANDROID_URL</code>.
        </p>
      </div>
    </dialog>
  );
}
