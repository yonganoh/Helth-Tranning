import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/', label: '달력' },
  { to: '/workout', label: '운동' },
  { to: '/diet', label: '식단' },
  { to: '/stats', label: '통계' },
  { to: '/body', label: '신체' },
]

/** 대시보드와 같은 다크 알약 탭. 고른 탭은 주황 알약으로 보인다 */
export function TabBar() {
  return (
    <div className="shrink-0 px-3 pt-1 pb-[calc(env(safe-area-inset-bottom)+8px)]">
      <nav className="grid grid-cols-5 gap-0.5 rounded-full border border-[var(--dock-bd)] bg-dock p-1.5 shadow-dock">
        {TABS.map(t => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) =>
              cn(
                'flex h-11 items-center justify-center rounded-full text-[13.5px] font-semibold text-dock-muted transition-colors',
                isActive && 'bg-primary font-extrabold text-primary-foreground shadow-[inset_0_1px_1px_rgba(255,255,255,.45),0_4px_12px_rgba(232,106,56,.45)]',
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
