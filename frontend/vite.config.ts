import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The page's own address goes along with each request (Host and X-Forwarded-Host), so the
    // backend can tell it apart from requests sent by other sites, as it can behind nginx.
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: false, xfwd: true },
      '/health': { target: 'http://localhost:8000', changeOrigin: false, xfwd: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
  },
})
