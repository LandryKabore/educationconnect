import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import { readFileSync } from "fs";

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, "package.json"), "utf-8")) as { version: string };

// Every build gets its own id, also written to /version.json: open tabs compare the two and
// show « Nouvelle version — Recharger » after each deployment, with nothing to publish by hand.
const APP_BASE =
  process.env.ELECTRON === "true"
    ? "./"
    : process.env.APP_BASE
      ? `/${process.env.APP_BASE.replace(/^\/+|\/+$/g, "")}/`
      : process.env.GITHUB_PAGES === "true"
        ? "/educationconnect/"
        : "/";
// Absolute base for the PWA manifest and service worker ("./" for Electron, which has none).
const WEB_BASE = APP_BASE === "./" ? "/" : APP_BASE;
const BUILD_ID = `${pkg.version}-${Date.now().toString(36)}`;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUILD_ID__: JSON.stringify(BUILD_ID) },
  // Electron needs relative assets; GitHub Pages needs the repo base path;
  // APP_BASE serves the app under a folder of another site (edufaso.lovable.app/app/).
  base: APP_BASE,
  plugins: [
    {
      name: "edufaso-version-file",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: pkg.version, build: BUILD_ID }) });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "favicon.png",
        "edufaso-logo.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
      ],
      manifest: {
        name: "EduFaso",
        short_name: "EduFaso",
        description: "Système de gestion scolaire pour le Burkina Faso",
        theme_color: "#0f766e",
        background_color: "#0f172a",
        display: "standalone",
        orientation: "portrait",
        lang: "fr",
        start_url: WEB_BASE,
        scope: WEB_BASE,
        icons: [
          {
            src: `${WEB_BASE}icons/icon-192.png`,
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: `${WEB_BASE}icons/icon-512.png`,
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: `${WEB_BASE}icons/icon-512.png`,
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        navigateFallback: `${WEB_BASE}index.html`,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "supabase-api",
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 },
            },
          },
          // Google Fonts (Lato, etc.): keep them after the first visit so the
          // installed app shows the right font on a weak or missing connection
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
