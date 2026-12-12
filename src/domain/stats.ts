import { assistedLoad } from './body'
import { estimate1RM } from './rm'
import { dateKey, parseDateKey } from './date'
import { PART_IDS } from './parts'
import { workingItems } from './session'
import type { Exercise, PartId, Session } from './types'

export type Period = 'week' | 'month' | 'quarter'
const PERIOD_DAYS: Record<Period, number> = { week: 7, month: 30, quarter: 90 }

/** 오늘을 포함해 최근 7·30·90일의 첫날 */
export function periodStart(todayKey: string, period: Period): string {
  const d = parseDateKey(todayKey)
  d.setDate(d.getDate() - (PERIOD_DAYS[period] - 1))
  return dateKey(d.getTime())
}

const round2 = (n: number) => Math.round(n * 100) / 100
const inRange = (s: Session, fromKey: string, toKey: string) => s.endedAt !== null && s.date >= fromKey && s.date <= toKey

export interface PartCount {
  part: PartId
  days: number
  sets: number
}

/** 부위별로 운동한 날 수와 완료한 세트 수. 많이 한 순서 */
export function partCounts(sessions: Session[], exercises: Map<string, Exercise>, fromKey: string, toKey: string): PartCount[] {
  const days = new Map<PartId, Set<string>>()
  const sets = new Map<PartId, number>()
  for (const s of sessions) {
    if (!inRange(s, fromKey, toKey)) continue
    for (const it of workingItems(s)) {
      const part = exercises.get(it.exerciseId)?.part
      if (!part) continue
      days.set(part, (days.get(part) ?? new Set()).add(s.date))
      sets.set(part, (sets.get(part) ?? 0) + it.sets.length)
    }
  }
  return PART_IDS.filter(p => days.has(p))
    .map(part => ({ part, days: days.get(part)!.size, sets: sets.get(part) ?? 0 }))
    .sort((a, b) => b.days - a.days || b.sets - a.sets)
}

export interface TrendPoint {
  date: string
  /** 그래프에 그리는 값: 최고 무게(kg), 최고 횟수, 최고 시간(초), 유산소는 거리(km) 또는 시간(분) */
  value: number
  /** 그날이 지금까지의 최고를 넘긴 날인가 */
  record: boolean
  /** 유산소: 그날 합계 */
  sec?: number
  km?: number
}

/**
 * 종목의 날짜별 추세. 날짜 오름차순.
 * 어시스트 종목은 bodyWeightAt으로 체중을 알면 실제 무게(체중 − 보조, 높을수록 좋음),
 * 모르면 보조 무게(적을수록 좋음)
 */
export function exerciseTrend(
  sessions: Session[],
  ex: Exercise,
  bodyWeightAt: (date: string) => number | null = () => null,
  /** 무게 종목: best 그날 최고 무게, e1rm 그날 세트 중 가장 큰 추정 1RM (15회 넘는 세트는 뺀다) */
  metric: TrendMetric = 'best',
): TrendPoint[] {
  const e1rm = metric === 'e1rm' && ex.mode === 'weight_reps'
  const byDate = new Map<string, { best: number; sec: number; km: number }>()
  for (const s of sessions) {
    if (s.endedAt === null) continue
    for (const it of workingItems(s)) {
      if (it.exerciseId !== ex.id) continue
      const bw = ex.mode === 'assist_reps' ? bodyWeightAt(s.date) : null
      const assist = ex.mode === 'assist_reps' && bw === null
      const cur = byDate.get(s.date) ?? { best: assist ? Infinity : 0, sec: 0, km: 0 }
      for (const set of it.sets) {
        const capable = (set.reps ?? 0) + (set.rir ?? 0)
        if (e1rm && (capable > 15 || (set.reps ?? 0) <= 0)) continue
        const v = e1rm ? Math.round(estimate1RM(set.weight ?? 0, capable) * 10) / 10 : bw !== null ? assistedLoad(bw, set.weight ?? 0) : ex.mode === 'weight_reps' || assist ? (set.weight ?? 0) : ex.mode === 'reps' ? (set.reps ?? 0) : (set.sec ?? 0)
        // 보조 무게는 적을수록 좋다
        cur.best = assist ? Math.min(cur.best, v) : Math.max(cur.best, v)
        cur.sec += set.sec ?? 0
        cur.km += set.km ?? 0
      }
      byDate.set(s.date, cur)
    }
  }
  const dates = [...byDate.keys()].sort()
  const cardio = ex.mode === 'time_distance'
  const useKm = cardio && dates.some(d => byDate.get(d)!.km > 0)
  const lowerIsBetter = ex.mode === 'assist_reps' && dates.some(d => bodyWeightAt(d) === null)
  let top = lowerIsBetter ? Infinity : -Infinity
  // 거리 추세에서는 거리를 적지 않은 날을 뺀다 (0으로 그리면 뚝 떨어진 것처럼 보인다)
  // 추정 1RM은 셀 세트가 없던 날(모두 16회 이상)을 뺀다
  const shown = useKm ? dates.filter(d => byDate.get(d)!.km > 0) : e1rm ? dates.filter(d => byDate.get(d)!.best > 0) : dates
  return shown.map((date, i) => {
    const d = byDate.get(date)!
    const value = cardio ? (useKm ? round2(d.km) : round2(d.sec / 60)) : d.best
    const record = i > 0 && (lowerIsBetter ? value < top : value > top)
    top = lowerIsBetter ? Math.min(top, value) : Math.max(top, value)
    return cardio ? { date, value, record, sec: d.sec, km: round2(d.km) } : { date, value, record }
  })
}

/** 추세 그래프의 값이 무엇인지 */
export type TrendMetric = 'best' | 'e1rm'

export function trendUnit(ex: Exercise, points: TrendPoint[], withBodyWeight = false, metric: TrendMetric = 'best'): { label: string; unit: string } {
  if (ex.mode === 'weight_reps') return metric === 'e1rm' ? { label: '추정 1RM', unit: 'kg' } : { label: '최고 무게', unit: 'kg' }
  if (ex.mode === 'assist_reps' && withBodyWeight) return { label: '실제 무게 (체중 − 보조)', unit: 'kg' }
  if (ex.mode === 'assist_reps') return { label: '보조 무게 (적을수록 좋음)', unit: 'kg' }
  if (ex.mode === 'reps') return { label: '최고 횟수', unit: '회' }
  if (ex.mode === 'time') return { label: '최고 시간', unit: '초' }
  return points.some(p => (p.km ?? 0) > 0) ? { label: '거리', unit: ex.distanceUnit ?? 'km' } : { label: '시간', unit: '분' }
}

/** 기록이 있는 종목만, 최근에 한 순서로 */
export function recordedExercises(sessions: Session[], exercises: Map<string, Exercise>): Exercise[] {
  const last = new Map<string, string>()
  for (const s of sessions) {
    if (s.endedAt === null) continue
    for (const it of workingItems(s)) {
      if ((last.get(it.exerciseId) ?? '') < s.date) last.set(it.exerciseId, s.date)
    }
  }
  return [...last.entries()]
    .sort((a, b) => b[1].localeCompare(a[1]))
    .flatMap(([id]) => exercises.get(id) ?? [])
}

/** 기간 안 유산소 합계. 층으로 적는 종목(스텝밀)은 km에 더하지 않고 따로 센다 */
export function cardioTotals(sessions: Session[], exercises: Map<string, Exercise>, fromKey: string, toKey: string) {
  let sec = 0
  let km = 0
  let floors = 0
  const days = new Set<string>()
  for (const s of sessions) {
    if (!inRange(s, fromKey, toKey)) continue
    for (const it of workingItems(s)) {
      const ex = exercises.get(it.exerciseId)
      if (ex?.part !== 'cardio') continue
      days.add(s.date)
      for (const set of it.sets) {
        sec += set.sec ?? 0
        if (ex.distanceUnit === '층') floors += set.km ?? 0
        else km += set.km ?? 0
      }
    }
  }
  return { sec, km: round2(km), floors: round2(floors), days: days.size }
}
