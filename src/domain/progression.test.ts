import { describe, expect, it } from 'vitest'
import { applyRangeUp, rangeProgress, validRange } from './progression'
import { bestOf } from './rm'

const set = (weight: number, reps: number, extra: object = {}) => ({ weight, reps, sec: null, km: null, done: true, ...extra })
const R = { min: 8, max: 12 }

describe('횟수 범위 자동 증량', () => {
  it('모든 세트가 12회를 채우면 +2.5kg', () => {
    expect(rangeProgress([set(30, 10, { kind: 'warmup' }), set(50, 12), set(50, 13)], R, 2.5)).toEqual({ kind: 'up', from: 50, to: 52.5 })
  })
  it('한 세트라도 못 채우거나 실패면 그대로', () => {
    expect(rangeProgress([set(50, 12), set(50, 11)], R, 2.5)).toEqual({ kind: 'keep' })
    expect(rangeProgress([set(50, 12, { failed: true, target: 12 })], R, 2.5)).toEqual({ kind: 'keep' })
    expect(rangeProgress([], R, 2.5)).toBeNull()
  })
  it('올린 무게와 최소 횟수로 깐다. 워밍업은 그대로', () => {
    const out = applyRangeUp([{ ...set(30, 10, { kind: 'warmup' }), done: false }, { ...set(50, 12), done: false }], R, 2.5)
    expect(out.map(s => [s.weight, s.reps])).toEqual([[30, 10], [52.5, 8]])
  })
  it('범위 검사', () => {
    expect(validRange(8, 12)).toBe(true)
    expect(validRange(12, 8)).toBe(false)
    expect(validRange(0, 5)).toBe(false)
  })
})

describe('RIR', () => {
  it('RIR을 적으면 할 수 있었던 횟수로 1RM을 추정한다', () => {
    const plain = bestOf([{ set: set(55, 8), date: null }])!
    const withRir = bestOf([{ set: set(55, 8, { rir: 2 }), date: null }])!
    expect(withRir.oneRM).toBeGreaterThan(plain.oneRM)
    expect(Math.round(withRir.oneRM * 10) / 10).toBe(Math.round((55 / (((1 / (1 + 10 / 30)) + 27 / 36) / 2)) * 10) / 10)
  })
})
