import { Settings as SettingsIcon } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import { useSettings } from '@/db/hooks'
import { getDriveState } from '@/db/driveSync'
import { ensureSeeded } from '@/db/repo'
import { preloadGoogle } from '@/lib/google'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { WorkoutPage } from '@/features/workout/WorkoutPage'
import { APP_NAME } from './config'
import { TabBar } from './TabBar'
import { UpdateBanner } from './UpdateBanner'

// 그래프 부품이 커서, 통계·신체 탭은 열 때 받아 온다 (첫 화면을 가볍게)
const StatsPage = lazy(() => import('@/features/stats/StatsPage').then(m => ({ default: m.StatsPage })))
const DietPage = lazy(() => import('@/features/diet/DietPage').then(m => ({ default: m.DietPage })))
const BodyPage = lazy(() => import('@/features/body/BodyPage').then(m => ({ default: m.BodyPage })))

export default function App() {
  const { theme } = useSettings()

  useEffect(() => {
    void ensureSeeded()
  }, [])

  // 드라이브에 연결돼 있으면 로그인 스크립트를 미리 받아 둔다 (운동을 저장하는 순간 창이 막히지 않게)
  useEffect(() => {
    void getDriveState().then(state => {
      if (state.connected) preloadGoogle()
    })
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches))
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])

  return (
    <HashRouter>
      <div className="mx-auto flex h-full max-w-[480px] flex-col bg-background">
        <UpdateBanner />
        <header className="flex h-12 shrink-0 items-center justify-between px-4 pt-[env(safe-area-inset-top)]">
          <span className="text-sm font-semibold text-muted-foreground">{APP_NAME}</span>
          <Link to="/settings" aria-label="설정" className="grid size-11 place-items-center rounded-full">
            <SettingsIcon className="size-5" aria-hidden />
          </Link>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">불러오는 중…</p>}>
            <Routes>
              <Route path="/" element={<CalendarPage />} />
              <Route path="/workout" element={<WorkoutPage />} />
              <Route path="/diet" element={<DietPage />} />
              <Route path="/stats" element={<StatsPage />} />
              <Route path="/body" element={<BodyPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </Suspense>
        </main>
        <TabBar />
      </div>
    </HashRouter>
  )
}
