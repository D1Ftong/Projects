import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Нативная оболочка iOS/Android поверх Vite-сборки (`npm run build` → webDir).
 * На устройстве задайте API: переменная окружения при сборке `VITE_API_ORIGIN=https://ваш-api`.
 */
const config: CapacitorConfig = {
  appId: "com.nodum.messenger",
  appName: "Nodum",
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  ios: {
    contentInset: "automatic",
    scrollEnabled: true,
    allowsLinkPreview: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 200,
      backgroundColor: "#0b1220",
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0b1220",
    },
  },
};

export default config;
