import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages 的项目站点部署在 /<repo>/ 子路径下，
// 构建时用 VITE_BASE=/<repo>/ 指定；本机服务仍用根路径，互不影响。
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1600,
  },
})
