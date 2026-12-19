import { Dumbbell, Moon, Settings as SettingsIcon, Sun, Volume2, VolumeX } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import { useSettings } from '@/db/hooks'
import { getDriveState } from '@/db/driveSync'
import { ensureSeeded, updateSettings } from '@/db/repo'
import { preloadGoogle } from '@/lib/google'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { WorkoutPage } from '@/features/workout/WorkoutPage'
import { APP_NAME } from './config'
import { TabBar } from './TabBar'
import { NativePip } from './NativePip'
import { UpdateBanner } from './UpdateBanner'

// 그래프 부품이 커서, 통계·신체 탭은 열 때 받아 온다 (첫 화면을 가볍게)
const StatsPage = lazy(() => import('@/features/stats/StatsPage').then(m => ({ default: m.StatsPage })))
const DietPage = lazy(() => import('@/features/diet/DietPage').then(m => ({ default: m.DietPage })))
const FormCheckPage = lazy(() => import('@/features/form/FormCheckPage').then(m => ({ default: m.FormCheckPage })))
const BodyPage = lazy(() => import('@/features/body/BodyPage').then(m => ({ default: m.BodyPage })))

const TOOL = 'grid size-10 place-items-center rounded-full border border-[var(--dock-bd)] bg-white/[.07] shadow-[inset_0_1px_0_rgba(255,255,255,.12)] transition-transform active:scale-[.92]'

export default function App() {
  const { theme, sound } = useSettings()
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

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
        <NativePip />
        {/* 대시보드와 같은 다크 알약 바 */}
        <div className="shrink-0 px-3 pt-[calc(env(safe-area-inset-top)+8px)] pb-1">
          <header className="flex h-12 items-center justify-between rounded-full border border-[var(--dock-bd)] bg-dock py-1 pr-1 pl-2 text-dock-ink shadow-dock">
            <span className="flex items-center gap-2.5">
              <span aria-hidden className="grid size-9 place-items-center rounded-full bg-[linear-gradient(145deg,#f3a27c,#e86a38)] text-xs font-extrabold text-[#1e1917] shadow-[inset_0_1px_1px_rgba(255,255,255,.5),0_4px_10px_rgba(232,106,56,.4)]">
                <Dumbbell className="size-4" />
              </span>
              <span className="text-sm font-bold">{APP_NAME}</span>
            </span>
            <span className="flex gap-1.5">
              {/* 대시보드처럼 둥근 도구 버튼: 화면 밝기, 소리, 설정 */}
              <button type="button" aria-label={isDark ? '밝은 화면으로' : '어두운 화면으로'} className={TOOL} onClick={() => void updateSettings({ theme: isDark ? 'light' : 'dark' })}>
                {isDark ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
              </button>
              <button type="button" aria-label="소리" aria-pressed={sound} className={TOOL} onClick={() => void updateSettings({ sound: !sound })}>
                {sound ? <Volume2 className="size-[18px]" aria-hidden /> : <VolumeX className="size-[18px] text-dock-muted" aria-hidden />}
              </button>
              <Link to="/settings" aria-label="설정" className={TOOL}>
                <SettingsIcon className="size-[18px]" aria-hidden />
              </Link>
            </span>
          </header>
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">불러오는 중…</p>}>
            <Routes>
              <Route path="/" element={<CalendarPage />} />
              <Route path="/workout" element={<WorkoutPage />} />
              <Route path="/diet" element={<DietPage />} />
              <Route path="/stats" element={<StatsPage />} />
              <Route path="/body" element={<BodyPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/form" element={<FormCheckPage />} />
            </Routes>
          </Suspense>
        </main>
        <TabBar />
      </div>
    </HashRouter>
  )
}
