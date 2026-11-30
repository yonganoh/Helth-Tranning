import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TrendChart } from '@/components/TrendChart'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { allFinishedSessions } from '@/db/repo'
import { dateKey, parseDateKey } from '@/domain/date'
import { formatDuration } from '@/domain/session'
import { cardioTotals, exerciseTrend, partCounts, periodStart, recordedExercises, trendUnit, type Period } from '@/domain/stats'
import { Segmented } from '@/features/settings/Segmented'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: '주' },
  { value: 'month', label: '월' },
  { value: 'quarter', label: '3개월' },
]
const PERIOD_TEXT: Record<Period, string> = { week: '최근 7일', month: '최근 30일', quarter: '최근 90일' }

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

export function StatsPage() {
  const [params, setParams] = useSearchParams()
  const [period, setPeriod] = useState<Period>('month')
  const settings = useSettings()
  const exercises = useExercisesMap()
  const sessions = useLiveQuery(allFinishedSessions, [])

  if (!sessions || exercises.size === 0) return null

  const todayKey = dateKey(Date.now())
  const from = periodStart(todayKey, period)
  const counts = partCounts(sessions, exercises, from, todayKey)
  const maxDays = Math.max(1, ...counts.map(c => c.days))
  const cardio = cardioTotals(sessions, exercises, from, todayKey)

  const recorded = recordedExercises(sessions, exercises)
  const chosen = recorded.find(e => e.id === params.get('ex')) ?? recorded[0]
  const points = chosen ? exerciseTrend(sessions, chosen) : []
  const unit = chosen ? trendUnit(chosen, points) : null
  const best = points.length > 0 ? Math.max(...points.map(p => p.value)) : null

  return (
    <div className="flex flex-col gap-6 p-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">통계</h1>
        <Segmented label="기간" value={period} options={PERIODS} onChange={setPeriod} />
      </div>

      {recorded.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 끝낸 운동이 없습니다. 운동을 기록하면 여기에 통계가 나옵니다.</p>
      ) : (
        <>
          <section aria-label="부위별 운동 횟수" className="flex flex-col gap-3">
            <div>
              <h2 className="text-base font-bold">부위별 운동 횟수</h2>
              <p className="text-xs text-muted-foreground">{PERIOD_TEXT[period]} · 운동한 날 수 기준</p>
            </div>
            {counts.length === 0 ? (
              <p className="text-sm text-muted-foreground">이 기간에는 기록이 없습니다.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {counts.map(c => (
                  <li key={c.part} className="grid grid-cols-[3.5rem_1fr] items-center gap-x-2 text-sm">
                    <span className="font-semibold">{settings.partNames[c.part]}</span>
                    <span className="flex items-center gap-2">
                      <i
                        className="block h-5 min-w-1 rounded-r"
                        style={{ width: `${(c.days / maxDays) * 60}%`, background: settings.partColors[c.part] }}
                      />
                      <span className="num shrink-0 text-muted-foreground">
                        {c.days}일 · {c.sets}세트
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {cardio.days > 0 && (
              <p className="num text-sm">
                유산소 합계 {cardio.km > 0 ? `${cardio.km}km · ` : ''}
                {formatDuration(cardio.sec)} ({cardio.days}일)
              </p>
            )}
          </section>

          {chosen && unit && (
            <section aria-label="종목 추세" className="flex flex-col gap-3">
              <div>
                <h2 className="text-base font-bold">종목 추세</h2>
                <p className="text-xs text-muted-foreground">기록한 모든 날 · 큰 점은 그날까지의 최고를 넘긴 날</p>
              </div>
              <select
                aria-label="종목"
                value={chosen.id}
                onChange={e => setParams({ ex: e.target.value }, { replace: true })}
                className="h-11 rounded-md border bg-transparent px-2 text-sm"
              >
                {recorded.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <p className="num text-lg font-bold">
                {unit.label} {best}
                {unit.unit}
              </p>
              {points.length >= 2 ? (
                <TrendChart points={points.map(p => ({ date: p.date, value: p.value, record: p.record }))} unit={unit.unit} />
              ) : (
                <p className="text-sm text-muted-foreground">기록이 하루뿐이라 그래프는 다음 기록부터 그려집니다.</p>
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 font-normal">날짜</th>
                    <th className="py-1 text-right font-normal">{unit.label}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().slice(0, 12).map(p => (
                    <tr key={p.date} className="border-t">
                      <td className="py-2">{dayText(p.date)}</td>
                      <td className="num py-2 text-right">
                        {p.value}
                        {unit.unit}
                        {p.record ? ' ★' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  )
}
