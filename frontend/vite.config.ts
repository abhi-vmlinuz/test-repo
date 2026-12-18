import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
// Split the big third-party libraries into their own long-lived chunks: the
// browser caches them across deploys and a page only downloads what it uses.
const chunkFor = (id: string): string | undefined => {
  if (!id.includes('node_modules')) return undefined
  if (id.includes('/three/') || id.includes('@react-three')) return 'three'
  if (id.includes('monaco')) return 'monaco'
  if (id.includes('xterm')) return 'xterm'
  if (id.includes('recharts') || id.includes('/d3-')) return 'charts'
  if (id.includes('@m3e')) return 'm3e'
  if (id.includes('framer-motion') || id.includes('/motion-')) return 'motion'
  if (id.includes('react-router')) return 'router'
  if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) return 'react'
  return 'vendor'
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: chunkFor,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: true,
    // @ts-ignore - allowedHosts might be a newer feature or custom property
    allowedHosts: true,
  },
})
