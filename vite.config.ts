import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";
import { licensesPlugin } from "./scripts/vite-licenses";
import { APP_VERSION } from "./src/lib/appVersion";

export default defineConfig({
  plugins: [
    TanStackRouterVite(),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    licensesPlugin(),
    // /version.json: the newest app version, read by api/cron/notify.ts for the update notices.
    {
      name: "dp-version-json",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: APP_VERSION }) });
      },
    },
    VitePWA({
      // 'prompt', not 'autoUpdate': autoUpdate reloads the open page the moment a new version
      // activates (e.g. when the app comes back from Recents after a deploy) and a half-typed
      // expense was lost. Now the new version waits for "Update now" or the next cold start.
      registerType: 'prompt',
      includeAssets: ['logo.png', 'logo-text.png', 'apple-touch-icon.png'],
      manifest: {
        // Install / store basics (Chat D, 2026-12-09). Screenshots live in public/screenshots.
        id: '/',
        name: 'Dream Pocket: Expense Manager',
        short_name: 'DreamPocket',
        description: 'Track personal and family expenses, budgets and income. Speak or scan a bill to add it, get reminders, and share a family budget.',
        lang: 'en',
        dir: 'ltr',
        categories: ['finance', 'productivity', 'lifestyle'],
        theme_color: '#f5f5f7',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Lets the site see that its own app is already installed (navigator.getInstalledRelatedApps).
        related_applications: [{ platform: 'webapp', url: 'https://dream-pocket.vercel.app/manifest.webmanifest' }],
        // Made by e2e/emu/store-shots.mts (sample data on the emulators).
        screenshots: [
          { src: 'screenshots/home.webp', sizes: '800x1600', type: 'image/webp', form_factor: 'narrow', label: 'Home: this month at a glance' },
          { src: 'screenshots/add-expense.webp', sizes: '800x1600', type: 'image/webp', form_factor: 'narrow', label: 'Add an expense by voice, bill scan or typing' },
          { src: 'screenshots/history.webp', sizes: '800x1600', type: 'image/webp', form_factor: 'narrow', label: 'History of every transaction' },
          { src: 'screenshots/reports.webp', sizes: '800x1600', type: 'image/webp', form_factor: 'narrow', label: 'Monthly reports' },
          { src: 'screenshots/home-wide.webp', sizes: '1440x900', type: 'image/webp', form_factor: 'wide', label: 'Dream Pocket on a computer' },
        ],
        shortcuts: [
          { name: 'Add expense', short_name: 'Add', url: '/add-expense', icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Budget', url: '/budget', icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Reports', url: '/reports', icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
        ],
      },
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // Store / install screenshots are big and only the browser's install sheet needs them.
        globIgnores: ['screenshots/**', 'og-image.png'],
        maximumFileSizeToCacheInBytes: 5000000,
      },
      devOptions: {
        enabled: true
      }
    })
  ],
  server: {
    port: 8081,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
  }
});
