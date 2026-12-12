import type { RepRange, SetEntry } from './types'

/** 지난번 세트로 본 횟수 범위 진행. up: 무게를 올릴 때, keep: 그대로 */
export type RangeProgress = { kind: 'up'; from: number; to: number } | { kind: 'keep' }

/**
 * 지난번 일하는 세트(완료, 워밍업 아님, 무게 있음)가 모두 max회 이상이면 무게를 step만큼 올린다.
 * 실패 세트가 하나라도 있으면 올리지 않는다. 볼 세트가 없으면 null
 */
export function rangeProgress(last: SetEntry[], range: RepRange, step: number): RangeProgress | null {
  const work = last.filter(s => s.done && s.kind !== 'warmup' && (s.weight ?? 0) > 0)
  if (work.length === 0) return null
  const hit = work.every(s => !s.failed && (s.reps ?? 0) >= range.max)
  if (!hit) return { kind: 'keep' }
  const from = Math.max(...work.map(s => s.weight ?? 0))
  return { kind: 'up', from, to: Math.round((from + step) * 100) / 100 }
}

/** 올린 무게로 세트를 깐다: 워밍업이 아닌 세트는 무게 +step, 횟수는 범위의 최소 */
export function applyRangeUp(sets: SetEntry[], range: RepRange, step: number): SetEntry[] {
  return sets.map(s => (s.kind === 'warmup' || s.weight === null ? s : { ...s, weight: Math.round(((s.weight ?? 0) + step) * 100) / 100, reps: range.min }))
}

/** 범위가 맞는지 (1 ≤ min < max ≤ 30) */
export function validRange(min: number, max: number): boolean {
  return Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max <= 30 && min < max
}
