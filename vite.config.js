import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/OzonZ/',
  server: {
    watch: {
      ignored: ['**/public/**']
    }
  },
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        page2: fileURLToPath(new URL('./page2.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
        sorry: fileURLToPath(new URL('./sorry.html', import.meta.url)),
        flower: fileURLToPath(new URL('./flower.html', import.meta.url)),
      },
    },
  },
})

