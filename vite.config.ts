/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const target = env.VITE_API_TARGET || 'http://localhost:8080'
  // 로컬 Spring이 Origin과 요청 Host를 대조할 수 있게 원래 Host를 유지한다.
  const changeOrigin = !['localhost', '127.0.0.1', '[::1]'].includes(new URL(target).hostname)
  return {
    plugins: [
      react(),
      // OCR은 파일 선택 후에만 실행한다. 워커와 인식 데이터도 앱과 같은 출처에서만 받는다.
      viteStaticCopy({
        targets: [
          {
            src: [
              'node_modules/tesseract.js/dist/worker.min.js',
              'node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt',
              'node_modules/tesseract.js/LICENSE.md',
              'node_modules/tesseract.js-core/LICENSE',
              'node_modules/tesseract.js-core/tesseract-core*-lstm.wasm.js',
              'node_modules/@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz',
              'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
            ],
            dest: 'ocr',
            rename: { stripBase: true },
          },
          {
            // 한글 CID 글꼴의 문자표와 스캔 PDF용 디코더도 자체 제공한다.
            src: 'node_modules/pdfjs-dist/{cmaps,standard_fonts,iccs,wasm}/*',
            dest: 'pdf',
            rename: { stripBase: 2 },
          },
        ],
      }),
    ],
    server: {
      // 백엔드에 CORS 설정이 없어서 개발 중에는 /api/* 를 프록시로 넘긴다.
      // 개발 서버(nginx, 80번)는 /api/* 를 그대로 받는다. 백엔드에 직접 붙일 때(8080)만
      // /health 가 /api 없이 있어서 경로를 바꿔 준다.
      proxy: {
        ...(new URL(target).port === '8080'
          ? { '/api/health': { target, changeOrigin, rewrite: () => '/health' } }
          : {}),
        '/api': { target, changeOrigin },
      },
    },
    test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'] },
  }
})
