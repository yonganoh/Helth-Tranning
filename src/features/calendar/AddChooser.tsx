import { CalendarClock, Dumbbell, Ruler, Utensils } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { parseDateKey } from '@/domain/date'

/** 달력에서 고른 날에 무엇을 추가할지 고른다. 아직 오지 않은 날은 계획만 세운다 */
export function AddChooser({ date, todayKey, onClose }: { date: string; todayKey: string; onClose: () => void }) {
  const d = parseDateKey(date)
  const future = date > todayKey
  const title = `${d.getMonth() + 1}월 ${d.getDate()}일 ${future ? '계획' : '기록 추가'}`
  const plan = { to: `/workout?plan=${date}`, label: '운동 계획', hint: '할 종목과 세트를 미리 정해 둡니다', Icon: CalendarClock }
  const options = future
    ? [plan, { to: `/diet?date=${date}`, label: '식단 계획', hint: '먹을 음식을 미리 정해 둡니다', Icon: Utensils }]
    : [
        { to: date === todayKey ? '/workout' : `/workout?date=${date}`, label: '운동 기록', hint: date === todayKey ? '오늘 운동을 시작하거나 이어서 합니다' : '그날 한 운동을 적습니다', Icon: Dumbbell },
        { to: `/diet?date=${date}`, label: '식단', hint: '끼니와 먹은 음식을 적습니다', Icon: Utensils },
        { to: `/body?add=${date}`, label: '신체 기록', hint: '몸무게·골격근량·체지방률을 적습니다', Icon: Ruler },
        plan,
      ]
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{future ? '무엇을 계획할까요?' : '무엇을 추가할까요?'}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {options.map(({ to, label, hint, Icon }) => (
            <Link key={label} to={to} aria-label={label} className="flex min-h-14 items-center gap-3 rounded-xl border px-4">
              <Icon className="size-5 shrink-0 text-primary" aria-hidden />
              <span className="flex flex-col">
                <span className="font-semibold">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </span>
            </Link>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
