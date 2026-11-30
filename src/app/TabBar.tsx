import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/', label: '달력' },
  { to: '/workout', label: '운동' },
  { to: '/diet', label: '식단' },
  { to: '/stats', label: '통계' },
  { to: '/body', label: '신체' },
]

export function TabBar() {
  return (
    <nav className="grid grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)]">
      {TABS.map(t => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.to === '/'}
          className={({ isActive }) =>
            cn('flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted-foreground',
              isActive && 'font-semibold text-primary')
          }
        >
          {({ isActive }) => (
            <>
              <i className={cn('h-1 w-6 rounded-full', isActive ? 'bg-primary' : 'bg-transparent')} />
              {t.label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
