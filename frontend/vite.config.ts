import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // Overridable so a second copy can run beside the Docker app on 3010 (scripts/uat/start.sh).
    port: Number(process.env.FRONTEND_PORT) || 5173,
    strictPort: !!process.env.FRONTEND_PORT,
    host: true,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:3010',
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
})
