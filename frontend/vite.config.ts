import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // In development the UI runs on :5173 and forwards API calls to FastAPI.
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
