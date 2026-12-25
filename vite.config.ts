import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  plugins: [VitePWA({ registerType: 'autoUpdate', includeAssets: ['icon-180.png'], manifest: {
    name: 'Casier', short_name: 'Casier', lang: 'fr', display: 'standalone', background_color: '#e9ebe6', theme_color: '#e9ebe6', start_url: './',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] } })],
});
