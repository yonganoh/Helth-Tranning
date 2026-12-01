import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './app/App'
import { announceUpdate } from './app/UpdateBanner'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 앱 파일을 폰에 받아 두는 서비스 워커를 켠다 (오프라인 사용, 홈 화면 설치).
// 새 버전을 받으면 화면 위에 알려 바로 바꿀 수 있게 하고, 그냥 두면 다른 앱으로 나갔을 때 바꾼다.
const applyUpdate = registerSW({
  immediate: true,
  onNeedRefresh() {
    announceUpdate(() => void applyUpdate(true))
    const swap = () => {
      if (document.visibilityState !== 'hidden') return
      document.removeEventListener('visibilitychange', swap)
      void applyUpdate(true)
    }
    document.addEventListener('visibilitychange', swap)
    swap()
  },
})

// 브라우저가 저장 공간이 모자랄 때 기록을 지우지 않도록 요청한다. 거절돼도 앱은 그대로 동작한다
void navigator.storage?.persist?.().catch(() => false)
