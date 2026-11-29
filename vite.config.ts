/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const target = env.VITE_API_TARGET || 'http://localhost:8080'
  return {
    plugins: [react()],
    server: {
      // 백엔드에 CORS 설정이 없어서 개발 중에는 /api/* 를 프록시로 넘긴다.
      // 개발 서버(nginx, 80번)는 /api/* 를 그대로 받는다. 백엔드에 직접 붙일 때(8080)만
      // /health 가 /api 없이 있어서 경로를 바꿔 준다.
      proxy: {
        ...(new URL(target).port === '8080'
          ? { '/api/health': { target, changeOrigin: true, rewrite: () => '/health' } }
          : {}),
        '/api': { target, changeOrigin: true },
      },
    },
    test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'] },
  }
})
