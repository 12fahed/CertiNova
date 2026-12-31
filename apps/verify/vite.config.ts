import { fileURLToPath, URL } from 'node:url'
import { pagesHeaders } from '@certinova/headers/vite'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  // pagesHeaders writes dist/_headers (CSP and security headers) for Cloudflare Pages.
  plugins: [vue(), tailwindcss(), pagesHeaders('verify')],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
  },
  // zxing-wasm loads its .wasm by URL; pre-bundling would move the module away from the file.
  optimizeDeps: {
    exclude: ['zxing-wasm'],
  },
})
