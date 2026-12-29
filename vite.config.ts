import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    VitePWA({
      // "autoUpdate" would reload the page while the owner is reading.
      registerType: 'prompt',
      // Icons already match globPatterns below.
      includeManifestIcons: false,
      injectRegister: null,
      manifest: {
        id: '/',
        name: 'Gibiteca',
        short_name: 'Gibiteca',
        description: 'Leitor pessoal de HQs em CBZ',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#17307f',
        theme_color: '#ffd21f',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App files only. Do not add runtimeCaching: Google responses must never be cached.
        globPatterns: ['**/*.{html,js,css,svg,png,woff2,cbz}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
