import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  root,
  publicDir: "public",
  build: {
    minify: false,
  },
  server: {
    host: process.env.VITE_DEV_HOST ?? "127.0.0.1",
    port: Number(process.env.VITE_DEV_PORT ?? 3000),
    proxy: {
      /* ws: иначе WebSocket /api/v1/ws остаётся на порту Vite и realtime-события не доходят до API */
      "/api": { target: "http://127.0.0.1:3001", changeOrigin: true, ws: true },
      "/health": { target: "http://127.0.0.1:3001", changeOrigin: true },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
    },
  },
});
