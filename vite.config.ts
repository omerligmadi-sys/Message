import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['favicon.svg'],
    manifest: {
      name: 'Character Messenger', short_name: 'CharacterChat', description: 'A private messenger for fictional characters.',
      theme_color: '#0b0f11', background_color: '#0b0f11', display: 'standalone', orientation: 'portrait',
      icons: [
        { src: '/icons/app-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
      ]
    }
  })]
});
