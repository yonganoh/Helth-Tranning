import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMoreRows } from '@/components/MoreRows'
import { TrendChart } from '@/components/TrendChart'
import { useBodyWeightAt, useExercisesMap, useSettings } from '@/db/hooks'
import { allFinishedSessions } from '@/db/repo'
import { dateKey, parseDateKey } from '@/domain/date'
import { formatDuration } from '@/domain/session'
import {
  cardioTotals, exerciseTrend, partCounts, periodStart, recordedExercises, trendUnit, type Period, type TrendMetric, type TrendPoint,
} from '@/domain/stats'
import { Segmented } from '@/features/settings/Segmented'
import { DietStats } from './DietStats'

const METRICS: { value: TrendMetric; label: string }[] = [
  { value: 'e1rm', label: '추정 1RM' },
  { value: 'best', label: '최고 무게' },
]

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

function Trend({ points, label, unit }: { points: TrendPoint[]; label: string; unit: string }) {
  const best = Math.max(...points.map(p => p.value))
  const { shown, more } = useMoreRows([...points].reverse(), 12)
  if (points.length === 0) {
    return <p className="text-sm text-muted-foreground">이 기준으로 볼 기록이 없습니다. 추정 1RM은 무게를 적은 15회 이하 세트만 계산합니다.</p>
  }
  return (
    <>
      <p className="num text-lg font-bold">
        {label} {best}
        {unit}
      </p>
      {points.length >= 2 ? (
        <TrendChart points={points.map(p => ({ date: p.date, value: p.value, record: p.record }))} unit={unit} />
      ) : (
        <p className="text-sm text-muted-foreground">기록이 하루뿐이라 그래프는 다음 기록부터 그려집니다.</p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-normal">날짜</th>
            <th className="py-1 text-right font-normal">{label}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(p => (
            <tr key={p.date} className="border-t">
              <td className="py-2">{dayText(p.date)}</td>
              <td className="num py-2 text-right">
                {p.value}
                {unit}
                {p.record ? ' ★' : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </>
  )
}

export function StatsPage() {
  const [params, setParams] = useSearchParams()
  const [period, setPeriod] = useState<Period>('month')
  const [metric, setMetric] = useState<TrendMetric>('e1rm')
  const settings = useSettings()
  const exercises = useExercisesMap()
  const bodyWeightAt = useBodyWeightAt()
  const sessions = useLiveQuery(allFinishedSessions, [])

  if (!sessions || exercises.size === 0) return null

  const todayKey = dateKey(Date.now())
  const from = periodStart(todayKey, period)
  const counts = partCounts(sessions, exercises, from, todayKey)
  const maxDays = Math.max(1, ...counts.map(c => c.days))
  const cardio = cardioTotals(sessions, exercises, from, todayKey)

  const recorded = recordedExercises(sessions, exercises)
  const asked = params.get('ex')
  // 주소로 받은 종목에 끝낸 기록이 없으면 다른 종목으로 바꿔 보여 주지 않고 그렇다고 알린다
  const missing = asked !== null && !recorded.some(e => e.id === asked)
  const chosen = missing ? undefined : (recorded.find(e => e.id === asked) ?? recorded[0])
  const points = chosen ? exerciseTrend(sessions, chosen, bodyWeightAt, metric) : []
  const unit = chosen ? trendUnit(chosen, points, points.length > 0 && points.every(p => bodyWeightAt(p.date) !== null), metric) : null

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
                {cardio.floors > 0 ? `${cardio.floors}층 · ` : ''}
                {formatDuration(cardio.sec)} ({cardio.days}일)
              </p>
            )}
          </section>

          <section aria-label="종목 추세" className="flex flex-col gap-3">
            <div>
              <h2 className="text-base font-bold">종목 추세</h2>
              <p className="text-xs text-muted-foreground">기록한 모든 날 · 큰 점과 ★는 그날까지의 최고를 넘긴 날</p>
            </div>
            <select
              aria-label="종목"
              value={chosen?.id ?? ''}
              onChange={e => setParams({ ex: e.target.value }, { replace: true })}
              className="h-11 rounded-md border bg-transparent px-2 text-sm"
            >
              {missing && <option value="">종목 고르기</option>}
              {recorded.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            {missing && (
              <p className="text-sm text-muted-foreground">
                {exercises.get(asked)?.name ?? '이 종목'}는 아직 끝낸 기록이 없습니다. 아래에서 다른 종목을 고를 수 있습니다.
              </p>
            )}
            {chosen?.mode === 'weight_reps' && (
              <div className="flex flex-col gap-1">
                <Segmented label="추세 기준" value={metric} options={METRICS} onChange={setMetric} />
                {metric === 'e1rm' && <p className="text-xs text-muted-foreground">그날 세트 중 무게·횟수로 추정한 1RM이 가장 큰 값 (15회 이하 세트만). 무게를 덜 들고 횟수를 늘린 날도 비교됩니다.</p>}
              </div>
            )}
            {chosen && unit && <Trend key={`${chosen.id}-${metric}`} points={points} label={unit.label} unit={unit.unit} />}
          </section>
        </>
      )}

      <DietStats from={from} to={todayKey} periodText={PERIOD_TEXT[period]} />
    </div>
  )
}
