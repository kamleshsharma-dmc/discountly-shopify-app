import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import process from "node:process";
import { resolve } from "node:path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiBaseUrl = env.VITE_API_BASE_URL?.replace(/\/+$/, "");

  if (!apiBaseUrl) {
    throw new Error("VITE_API_BASE_URL must be set in frontend/.env.");
  }

  if (!env.VITE_SHOPIFY_API_KEY) {
    throw new Error("VITE_SHOPIFY_API_KEY (Shopify app ka Client ID) must be set.");
  }

  return {
    plugins: [react()],
    // Do pages: admin app (index.html) + public influencer portal (portal.html, App Bridge ke bina)
    build: {
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, "index.html"),
          portal: resolve(import.meta.dirname, "portal.html"),
        },
      },
    },
    server: {
      port: 5173,
    },
  };
});



