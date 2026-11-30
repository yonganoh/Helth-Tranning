import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// 느린 CI에서도 저장소 읽기를 기다릴 수 있게 기본 1초 대기를 늘린다
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

// jsdom에 없는 포인터 캡처 (아래에서 올라오는 창이 쓴다)
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.hasPointerCapture = () => false
}
