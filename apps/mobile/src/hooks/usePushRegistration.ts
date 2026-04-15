import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";
import { PUSH_PROJECT_ID } from "../config/env";

type PushOpts = {
  enabled: boolean;
  onToken: (token: string, platform: string) => Promise<void>;
  onError?: (message: string) => void;
};

export function usePushRegistration(opts: PushOpts): void {
  useEffect(() => {
    if (!opts.enabled) return;
    let alive = true;
    (async () => {
      try {
        if (!Device.isDevice) return;
        const existing = await Notifications.getPermissionsAsync();
        let status = existing.status;
        if (status !== "granted") {
          const next = await Notifications.requestPermissionsAsync();
          status = next.status;
        }
        if (status !== "granted") return;
        const tokenResp = await Notifications.getExpoPushTokenAsync({
          projectId: PUSH_PROJECT_ID || undefined,
        });
        if (!alive || !tokenResp.data) return;
        await opts.onToken(tokenResp.data, Platform.OS);
      } catch {
        opts.onError?.("Не удалось инициализировать push-уведомления");
      }
    })();
    return () => {
      alive = false;
    };
  }, [opts]);
}
