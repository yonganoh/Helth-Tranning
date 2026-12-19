import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './app/App'
import { announceUpdate } from './app/UpdateBanner'
import './index.css'
import { isNative } from './lib/native'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/** 휴식 타이머가 아직 도는 중인지 (useRestTimer가 끝나는 시각을 여기에 적어 둔다) */
function restRunning(): boolean {
  try {
    return Number(sessionStorage.getItem('restEndAt')) > Date.now()
  } catch {
    return false
  }
}

// 앱 파일을 폰에 받아 두는 서비스 워커를 켠다 (오프라인 사용, 홈 화면 설치).
// 새 버전을 받으면 화면 위에 알려 바로 바꿀 수 있게 하고, 그냥 두면 다른 앱으로 나갔을 때 바꾼다.
// 안드로이드 앱은 앱 안에 파일이 들어 있으므로 서비스 워커를 쓰지 않는다
const applyUpdate = isNative ? () => Promise.resolve() : registerSW({
  immediate: true,
  onNeedRefresh() {
    announceUpdate(() => void applyUpdate(true))
    const swap = () => {
      if (document.visibilityState !== 'hidden') return
      // 휴식 타이머가 도는 중에 새로 고치면 예약해 둔 알람 소리가 사라진다. 끝난 뒤 다음에 나갈 때 바꾼다
      if (restRunning()) return
      document.removeEventListener('visibilitychange', swap)
      void applyUpdate(true)
    }
    document.addEventListener('visibilitychange', swap)
    swap()
  },
})

// 브라우저가 저장 공간이 모자랄 때 기록을 지우지 않도록 요청한다. 거절돼도 앱은 그대로 동작한다
void navigator.storage?.persist?.().catch(() => false)
