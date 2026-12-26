import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  plugins: [
    // En développement seulement : autorise le simulateur Firebase et le rechargement de Vite.
    { name: 'csp-dev', apply: 'serve', transformIndexHtml: h => h.replace("connect-src 'self'", "connect-src 'self' ws: http://127.0.0.1:9099 http://127.0.0.1:8089") },
    VitePWA({ registerType: 'autoUpdate', includeAssets: ['icon-180.png'], workbox: { globPatterns: ['**/*.{js,css,html,woff2}'] }, manifest: {
    name: 'Casier', short_name: 'Casier', lang: 'fr', display: 'standalone', background_color: '#6b1c38', theme_color: '#6b1c38', start_url: './',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] } })],
});
