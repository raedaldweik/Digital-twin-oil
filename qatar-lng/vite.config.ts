import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base so the production build can be hosted from any path.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2500 },
})
