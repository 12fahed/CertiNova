import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

const web = (path: string) => fileURLToPath(new URL(`../web/${path}`, import.meta.url))

/** The web app's sources with the desktop entry (src/main.ts). Tauri loads dist/. */
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // Its own .env files: the web app's (and their accounts settings) stay out.
  envDir: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: web('public'),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    'import.meta.env.VITE_PLATFORM': JSON.stringify('desktop'),
  },
  resolve: {
    alias: {
      '@': web('src'),
    },
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5176,
    strictPort: true,
  },
})
