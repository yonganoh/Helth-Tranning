import type { SetEntry } from './types'

/**
 * 반복 횟수로 1RM 대비 몇 %를 들 수 있는지. Epley(1 / (1 + r/30))와 Brzycki((37 − r) / 36)의 평균.
 * 하나만 쓰면 횟수가 많을 때 Epley는 높게, Brzycki는 낮게 나오므로 둘을 섞는다
 */
export function rmPercent(reps: number): number {
  if (reps <= 1) return 1
  const epley = 1 / (1 + reps / 30)
  const brzycki = (37 - reps) / 36
  return (epley + brzycki) / 2
}

/** 무게 × 횟수로 추정한 1RM (kg) */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  return weight / rmPercent(reps)
}

/** 1RM으로 n회를 할 수 있는 무게 (kg, 소수 둘째 자리) */
export function weightForReps(oneRM: number, reps: number): number {
  return Math.round(oneRM * rmPercent(reps) * 100) / 100
}

/** 원판 단위로 내림 (안전하게 가벼운 쪽). 단위가 0이면 그대로 */
export function roundDownTo(weight: number, step: number): number {
  if (step <= 0) return weight
  return Math.round(Math.floor(weight / step + 1e-9) * step * 100) / 100
}

export interface RmRow {
  reps: number
  /** 계산 그대로 */
  exact: number
  /** 원판 단위로 내린 무게 */
  plate: number
  /** 1RM 대비 % */
  pct: number
}

/** 1RM ~ maxReps RM 표 */
export function rmTable(oneRM: number, step: number, maxReps = 15): RmRow[] {
  return Array.from({ length: maxReps }, (_, k) => {
    const reps = k + 1
    const exact = weightForReps(oneRM, reps)
    return { reps, exact, plate: roundDownTo(exact, step), pct: Math.round(rmPercent(reps) * 100) }
  })
}

export interface BestSet {
  weight: number
  reps: number
  oneRM: number
  /** 그 세트를 한 날 (오늘 하는 중이면 null) */
  date: string | null
}

/**
 * 세트들 가운데 추정 1RM이 가장 큰 세트. 워밍업·빈 세트·15회 넘는 세트는 뺀다
 * (횟수가 너무 많으면 추정이 맞지 않는다)
 */
export function bestOf(sets: { set: SetEntry; date: string | null }[]): BestSet | null {
  let best: BestSet | null = null
  for (const { set, date } of sets) {
    const w = set.weight ?? 0
    const r = set.reps ?? 0
    // RIR을 적었으면 "할 수 있었던 횟수"로 계산한다
    const capable = r + (set.rir ?? 0)
    if (!set.done || set.kind === 'warmup' || w <= 0 || r <= 0 || capable > 15) continue
    const oneRM = estimate1RM(w, capable)
    if (!best || oneRM > best.oneRM) best = { weight: w, reps: r, oneRM, date }
  }
  return best
}
