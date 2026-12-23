import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  // No computador, a API roda à parte (npx wrangler dev) e o site a alcança por aqui.
  server: { proxy: { '/api': 'http://localhost:8787' } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // Endereços da API (como a volta do login com Google) não são páginas do app.
      workbox: { navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: 'Onde Tem Barra',
        short_name: 'Onde Tem Barra',
        description: 'O mapa de quem treina na rua.',
        lang: 'pt-BR',
        // O app instalado abre direto no mapa; a página de entrada é para quem chega pelo site.
        start_url: './#/mapa',
        scope: '.',
        display: 'standalone',
        background_color: '#F4F1E8',
        theme_color: '#0F3D2E',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
