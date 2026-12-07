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
          // saari react family ek hi chunk — alag instances banne se page crash hota hai
          if (p.startsWith('react')) return 'vendor'
          // firebase self-contained hai, safely alag
          if (p.startsWith('@firebase') || p === 'firebase') return 'firebase'
        },
      },
    },
  },
})
