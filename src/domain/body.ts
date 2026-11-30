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
