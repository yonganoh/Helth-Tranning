import type { BodyEntry } from './types'

export interface MetricSummary {
  latest: number
  latestDate: string
  /** 기간 안 첫 값에서 최근 값까지의 변화. 기간 안에 값이 하나뿐이면 null */
  delta: number | null
}

/** 한 항목의 기록에서 최근 값과 기간 안 변화를 구한다 */
export function metricSummary(entries: BodyEntry[], fromKey: string): MetricSummary | null {
  if (entries.length === 0) return null
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  const last = sorted[sorted.length - 1]
  const inPeriod = sorted.filter(e => e.date >= fromKey)
  const delta = inPeriod.length >= 2 ? Math.round((last.value - inPeriod[0].value) * 100) / 100 : null
  return { latest: last.value, latestDate: last.date, delta }
}

/** 신체 탭 몸무게 항목의 id */
export const BODY_WEIGHT_ID = 'weight'

/**
 * 그날의 체중. 그날 또는 그 전 가장 최근 몸무게, 없으면 그 뒤 첫 몸무게.
 * 몸무게 기록이 하나도 없으면 null
 */
export function bodyWeightOn(entries: BodyEntry[], date: string): number | null {
  let before: BodyEntry | null = null
  let after: BodyEntry | null = null
  for (const e of entries) {
    if (e.metricId !== BODY_WEIGHT_ID || !(e.value > 0)) continue
    if (e.date <= date) {
      if (!before || e.date > before.date) before = e
    } else if (!after || e.date < after.date) after = e
  }
  return (before ?? after)?.value ?? null
}

/** 어시스트 운동에서 실제로 든 무게 = 체중 − 보조 무게 (0 아래로는 내려가지 않는다) */
export function assistedLoad(bodyWeight: number, assist: number): number {
  return Math.max(0, Math.round((bodyWeight - assist) * 100) / 100)
}
