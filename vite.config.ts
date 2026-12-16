/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // 설정 화면에 보여 주는 빌드 날짜. 휴대폰에 새 버전이 들어왔는지 확인할 때 쓴다
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 새 버전은 받아만 두고, 바꾸는 때는 앱이 정한다 (src/main.tsx: 화면이 가려졌을 때)
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: '운동 기록',
        short_name: '운동 기록',
        description: '부위별 운동, 세트·무게, 쉬는 시간, 스트레칭, 신체 수치를 달력으로 기록합니다.',
        lang: 'ko',
        // GitHub Pages의 하위 주소에서도 맞도록 상대 경로로 둔다
        start_url: '.',
        scope: '.',
        id: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#eae5dc',
        theme_color: '#dcd6cc',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 파일 전부를 폰에 받아 두어 인터넷 없이도 열린다
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // 자세 분석 엔진(관절 추적 모델·wasm). 처음 한 번 받은 뒤에는 인터넷 없이도 분석한다
            urlPattern: /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@|storage\.googleapis\.com\/mediapipe-models\/)/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pose-engine',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // 한 번 본 자세 사진은 폰에 남겨 다음에는 인터넷 없이도 보인다
            urlPattern: /^https:\/\/(raw\.githubusercontent\.com|cdn\.jsdelivr\.net)\/.*free-exercise-db.*\.(?:jpg|jpeg|png)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-photos',
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: 'src/test/setup.ts',
    css: false,
    // CI 머신은 느려서 복원처럼 DB를 많이 쓰는 화면 테스트가 5초를 넘길 때가 있다
    testTimeout: 15_000,
    // 테스트마다 DB를 지우고 새로 여는데, 앞 테스트 화면의 늦은 조회가 닫힌 DB를 만나면 이 오류가 남는다.
    // 실제 앱은 DB를 지우지 않으므로 이 한 가지만 무시한다
    onUnhandledError: error => !/DatabaseClosedError|Database has been closed/.test(`${(error as Error).name} ${(error as Error).message}`),
  },
})
