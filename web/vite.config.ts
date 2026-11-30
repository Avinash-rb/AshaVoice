import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, `npm run dev` proxies /api to the API container (exposed on localhost:8000).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8000' } },
})
