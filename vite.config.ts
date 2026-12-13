import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";
import { licensesPlugin } from "./scripts/vite-licenses";

export default defineConfig({
  plugins: [
    TanStackRouterVite(),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    licensesPlugin(),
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
