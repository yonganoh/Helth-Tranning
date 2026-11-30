import { Settings as SettingsIcon } from 'lucide-react'
import { useEffect } from 'react'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import { ensureSeeded } from '@/db/repo'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { WorkoutPage } from '@/features/workout/WorkoutPage'
import { APP_NAME } from './config'
import { TabBar } from './TabBar'

function ComingSoon({ title }: { title: string }) {
  return (
    <div className="p-4">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-6 text-sm text-muted-foreground">다음 단계에서 추가됩니다</p>
    </div>
  )
}

function Placeholder({ title }: { title: string }) {
  return <div className="p-4"><h1 className="text-xl font-bold">{title}</h1></div>
}

export default function App() {
  useEffect(() => {
    void ensureSeeded()
  }, [])

  return (
    <HashRouter>
      <div className="mx-auto flex h-full max-w-[480px] flex-col bg-background">
        <header className="flex h-12 shrink-0 items-center justify-between px-4 pt-[env(safe-area-inset-top)]">
          <span className="text-sm font-semibold text-muted-foreground">{APP_NAME}</span>
          <Link to="/settings" aria-label="설정" className="grid size-11 place-items-center rounded-full">
            <SettingsIcon className="size-5" aria-hidden />
          </Link>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<CalendarPage />} />
            <Route path="/workout" element={<WorkoutPage />} />
            <Route path="/stats" element={<ComingSoon title="통계" />} />
            <Route path="/body" element={<ComingSoon title="신체" />} />
            <Route path="/settings" element={<Placeholder title="설정" />} />
          </Routes>
        </main>
        <TabBar />
      </div>
    </HashRouter>
  )
}
