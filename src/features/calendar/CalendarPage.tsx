import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createContext, useContext, useMemo, useState } from 'react'
import { DayPicker, type DayButtonProps } from 'react-day-picker'
import { ko } from 'react-day-picker/locale'
import { Link } from 'react-router-dom'
import { lastBackupAt } from '@/db/backup'
import { mealsBetween, mealsOn } from '@/db/diet'
import { getDriveState, isUploadStuck } from '@/db/driveSync'
import { useActiveSession, useExercisesMap, useSettings } from '@/db/hooks'
import { allFinishedSessions, getPlan, plansBetween, planItemsLeft, sessionsBetween } from '@/db/repo'
import { daysSinceBackup } from '@/domain/backup'
import { dateKey, parseDateKey } from '@/domain/date'
import { PART_IDS } from '@/domain/parts'
import { summarizeDay } from '@/domain/session'
import type { PartId, Session } from '@/domain/types'
import { cn } from '@/lib/utils'
import { AddChooser } from './AddChooser'
import { DaySummaryCard } from './DaySummaryCard'

const MAX_DOTS = 4
const BACKUP_REMIND_DAYS = 30

interface Dots {
  byDate: Map<string, PartId[]>
  stretched: Set<string>
  /** 운동 계획이나 먹지 않은 계획 음식이 있는 날 */
  planned: Set<string>
  colors: Record<PartId, string>
  todayKey: string
  selected: string
  onTap: (key: string) => void
}
const DotsContext = createContext<Dots | null>(null)

function DotDay({ day, modifiers: _modifiers, className: _className, children: _children, ...props }: DayButtonProps) {
  const ctx = useContext(DotsContext)
  const key = dateKey(day.date.getTime())
  const parts = ctx?.byDate.get(key) ?? []
  return (
    <button
      {...props}
      onClick={e => {
        props.onClick?.(e)
        ctx?.onTap(key)
      }}
      type="button"
      className={cn('flex h-[52px] w-full flex-col items-center gap-1.5 rounded-xl pt-1.5', ctx?.selected === key && 'bg-accent')}
    >
      <span className={cn('num px-1.5 text-sm', ctx?.todayKey === key && 'rounded-full bg-foreground text-background')}>
        {day.date.getDate()}
      </span>
      <span className="flex h-2 items-center gap-[3px]">
        {parts.slice(0, MAX_DOTS).map(p => (
          <i key={p} data-part={p} className="size-[7px] rounded-full" style={{ background: ctx?.colors[p] }} />
        ))}
        {ctx?.stretched.has(key) && <i data-stretch className="size-[6px] rotate-45 bg-muted-foreground" />}
        {ctx?.planned.has(key) && <i data-plan className="size-[7px] rounded-full border-[1.5px] border-foreground/60" />}
      </span>
    </button>
  )
}

function monthRange(month: Date): [string, string] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  return [dateKey(first.getTime()), dateKey(last.getTime())]
}

const EMPTY: Session[] = []
const EMPTY_SET = new Set<string>()

export function CalendarPage() {
  const todayKey = dateKey(Date.now())
  const [month, setMonth] = useState(() => parseDateKey(todayKey))
  const [selected, setSelected] = useState(todayKey)
  const settings = useSettings()
  const exercises = useExercisesMap()
  const active = useActiveSession()

  const [from, to] = monthRange(month)
  const sessions = useLiveQuery(() => sessionsBetween(from, to), [from, to]) ?? EMPTY
  const selectedSessions = useLiveQuery(() => sessionsBetween(selected, selected), [selected]) ?? EMPTY
  const selectedMeals = useLiveQuery(() => mealsOn(selected), [selected]) ?? []
  // 미래는 계획 전체, 오늘·지난 날은 아직 운동에 넣지 않은 계획 종목만
  const selectedPlan = useLiveQuery(
    async () => (selected > todayKey ? ((await getPlan(selected))?.items ?? []) : planItemsLeft(selected)),
    [selected, todayKey],
  ) ?? []
  const planned = useLiveQuery(async () => {
    // 지난 날·오늘은 아직 운동에 넣지 않은 계획 종목이 남아 있을 때만 점을 찍는다
    const days = new Set<string>()
    for (const p of await plansBetween(from, to)) if (p.date > todayKey || (await planItemsLeft(p.date)).length > 0) days.add(p.date)
    for (const m of await mealsBetween(from, to)) if (m.items.some(it => it.planned)) days.add(m.date)
    return days
  }, [from, to, todayKey]) ?? EMPTY_SET

  const byDate = useMemo(() => {
    const grouped = new Map<string, Session[]>()
    for (const s of sessions) grouped.set(s.date, [...(grouped.get(s.date) ?? []), s])
    return new Map([...grouped].map(([date, list]) => [date, summarizeDay(list, exercises).parts]))
  }, [sessions, exercises])
  const stretched = useMemo(
    () => new Set(sessions.filter(s => s.stretchPre.length + s.stretchPost.length > 0).map(s => s.date)),
    [sessions],
  )

  // 기록이 있는데 백업한 적이 없거나 30일이 넘었으면 알려 준다
  const backupNote = useLiveQuery(async () => {
    if ((await allFinishedSessions()).length === 0) return null
    const drive = await getDriveState()
    if (drive.conflict) return '구글 드라이브에 이미 백업이 있습니다. 설정에서 복원할지 덮어쓸지 골라 주세요.'
    if (isUploadStuck(drive, Date.now())) return '구글 드라이브에 올리지 못한 기록이 있습니다. 설정에서 「지금 백업」을 눌러 주세요.'
    const days = daysSinceBackup(await lastBackupAt(), Date.now())
    if (days === null) return '아직 백업한 적이 없습니다. 설정에서 파일로 백업해 두세요.'
    return days > BACKUP_REMIND_DAYS ? `마지막 백업이 ${days}일 전입니다. 설정에서 백업해 두세요.` : null
  }, [])

  // 이미 선택된 날짜를 한 번 더 누르면(간격 상관없이) 그날 무엇을 추가할지 고르는 창을 연다. 아직 오지 않은 날은 계획을 고른다
  const [adding, setAdding] = useState<string | null>(null)
  const onTap = (key: string) => {
    if (key === selected) setAdding(key)
  }

  const shift = (delta: number) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">
          {month.getFullYear()}년 {month.getMonth() + 1}월
        </h1>
        <div className="flex">
          <button type="button" aria-label="이전 달" className="grid size-11 place-items-center rounded-full" onClick={() => shift(-1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button type="button" aria-label="다음 달" className="grid size-11 place-items-center rounded-full" onClick={() => shift(1)}>
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      <DotsContext.Provider value={{ byDate, stretched, planned, colors: settings.partColors, todayKey, selected, onTap }}>
        <DayPicker
          mode="single"
          required
          selected={parseDateKey(selected)}
          onSelect={d => d && setSelected(dateKey(d.getTime()))}
          month={month}
          onMonthChange={setMonth}
          hideNavigation
          locale={ko}
          weekStartsOn={settings.weekStart}
          labels={{ labelDayButton: d => `${d.getMonth() + 1}월 ${d.getDate()}일` }}
          components={{ DayButton: DotDay }}
          classNames={{
            root: 'w-full',
            months: 'w-full',
            month: 'w-full',
            month_caption: 'hidden',
            month_grid: 'w-full table-fixed border-collapse',
            weekday: 'pb-1 text-center text-[11px] font-normal text-muted-foreground',
            day: 'p-0.5',
          }}
        />
      </DotsContext.Provider>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {PART_IDS.map(p => (
          <span key={p} className="flex items-center gap-1">
            <i className="size-[7px] rounded-full" style={{ background: settings.partColors[p] }} />
            {settings.partNames[p]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <i className="size-[6px] rotate-45 bg-muted-foreground" />
          스트레칭
        </span>
        <span className="flex items-center gap-1">
          <i className="size-[7px] rounded-full border-[1.5px] border-foreground/60" />
          계획
        </span>
      </div>
      <p className="text-[11px] text-muted-foreground">날짜를 한 번 더 누르면 그날 기록을 추가하거나 계획을 세울 수 있습니다.</p>

      {backupNote && (
        <Link to="/settings" className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
          {backupNote}
        </Link>
      )}

      <DaySummaryCard date={selected} todayKey={todayKey} sessions={selectedSessions} meals={selectedMeals} planItems={selectedPlan} onAdd={() => setAdding(selected)} exercises={exercises} settings={settings} />

      {adding && <AddChooser date={adding} todayKey={todayKey} onClose={() => setAdding(null)} />}

      <Link
        to="/workout"
        className="flex h-14 items-center justify-center rounded-2xl bg-primary text-base font-bold text-primary-foreground"
      >
        {active ? '운동 이어서 하기' : '오늘 운동 시작'}
      </Link>
    </div>
  )
}
