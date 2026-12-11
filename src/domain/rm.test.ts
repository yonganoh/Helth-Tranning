import { describe, expect, it } from 'vitest'
import { bestOf, estimate1RM, rmPercent, rmTable, roundDownTo, weightForReps } from './rm'

const set = (weight: number, reps: number, extra: object = {}) => ({ weight, reps, sec: null, km: null, done: true, ...extra })

describe('RM 계산', () => {
  it('1회는 100%, 횟수가 늘수록 줄어든다', () => {
    expect(rmPercent(1)).toBe(1)
    expect(Math.round(rmPercent(8) * 1000) / 10).toBe(79.8)
    expect(Math.round(rmPercent(12) * 1000) / 10).toBe(70.4)
    expect(Math.round(rmPercent(15) * 1000) / 10).toBe(63.9)
  })
  it('55kg × 8회면 1RM 약 69kg, 12RM 약 48.6kg', () => {
    const one = estimate1RM(55, 8)
    expect(Math.round(one * 10) / 10).toBe(69)
    expect(weightForReps(one, 12)).toBeCloseTo(48.6, 1)
    expect(weightForReps(one, 8)).toBeCloseTo(55, 5)
  })
  it('원판 단위로 내린다', () => {
    expect(roundDownTo(48.6, 2.5)).toBe(47.5)
    expect(roundDownTo(50, 2.5)).toBe(50)
    expect(roundDownTo(48.6, 1)).toBe(48)
  })
  it('표는 1~15RM', () => {
    const t = rmTable(100, 2.5)
    expect(t).toHaveLength(15)
    expect(t[0]).toEqual({ reps: 1, exact: 100, plate: 100, pct: 100 })
    expect(t[14].reps).toBe(15)
  })
  it('가장 센 세트를 고른다. 워밍업·미완료·16회 이상은 뺀다', () => {
    const best = bestOf([
      { set: set(100, 1, { kind: 'warmup' }), date: '2026-12-01' },
      { set: set(60, 5), date: '2026-12-01' },
      { set: set(55, 8), date: '2026-12-05' },
      { set: set(40, 20), date: '2026-12-05' },
      { set: { ...set(70, 6), done: false }, date: null },
    ])
    expect(best).toMatchObject({ weight: 55, reps: 8, date: '2026-12-05' })
    expect(bestOf([])).toBeNull()
  })
})
