import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const p = String(id).split('node_modules/').pop() || ''
          if (p.startsWith('recharts') || p.startsWith('@n')) return 'charts'
          if (p.startsWith('hls.js')) return 'hls'
          if (p.startsWith('@firebase') || p.startsWith('firebase')) return 'firebase'
          if (p.startsWith('react-dom')) return 'vendor'
          if (p === 'react') return 'vendor'
          if (p.startsWith('react-router')) return 'vendor'
        },
      },
    },
  },
})
