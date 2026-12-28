import { fileURLToPath, URL } from 'node:url'
import { pagesHeaders } from '@certinova/headers/vite'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  // pagesHeaders writes dist/_headers (CSP and security headers) for Cloudflare Pages.
  plugins: [vue(), tailwindcss(), pagesHeaders('web')],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // The database worker (@certinova/storage/web) is an ES module and loads sqlite3.wasm by URL.
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
})
