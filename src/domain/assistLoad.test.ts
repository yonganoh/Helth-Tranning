import { describe, expect, it } from 'vitest'
import { assistedLoad, bodyWeightOn } from './body'
import { sessionTotals, summarizeDay } from './session'
import { exerciseTrend, trendUnit } from './stats'
import type { BodyEntry, Exercise, Session } from './types'

const w = (date: string, value: number, metricId = 'weight'): BodyEntry => ({ id: `${metricId}|${date}`, metricId, date, value })
const ex: Exercise = { id: 'ap', name: '어시스트 풀업', part: 'back', mode: 'assist_reps' } as Exercise
const exMap = new Map([[ex.id, ex]])
const session = (date: string, sets: [number, number][]): Session =>
  ({
    id: date, date, startedAt: 0, endedAt: 60000, stretchPre: [], stretchPost: [], memo: '',
    items: [{ exerciseId: 'ap', memo: '', sets: sets.map(([weight, reps]) => ({ weight, reps, sec: null, km: null, done: true })) }],
  }) as unknown as Session

describe('체중 − 보조 무게', () => {
  it('그날 또는 그 전 가장 최근 몸무게를 쓴다', () => {
    const entries = [w('2026-12-01', 72), w('2026-12-05', 71), w('2026-12-03', 30, 'muscle')]
    expect(bodyWeightOn(entries, '2026-12-04')).toBe(72)
    expect(bodyWeightOn(entries, '2026-12-05')).toBe(71)
    expect(bodyWeightOn(entries, '2026-11-20')).toBe(72)
    expect(bodyWeightOn([w('2026-12-01', 30, 'muscle')], '2026-12-04')).toBeNull()
  })

  it('실제 무게는 체중에서 보조를 뺀 값이고 0 아래로 가지 않는다', () => {
    expect(assistedLoad(72, 20)).toBe(52)
    expect(assistedLoad(50, 60)).toBe(0)
  })

  it('체중을 알면 볼륨에 (체중 − 보조) × 횟수를 더한다', () => {
    const s = session('2026-12-04', [[20, 10], [30, 8]])
    expect(sessionTotals(s.items, exMap).volume).toBe(0)
    expect(sessionTotals(s.items, exMap, 72).volume).toBe(52 * 10 + 42 * 8)
  })

  it('요약에 실제 무게를 같이 보여 준다', () => {
    const s = session('2026-12-04', [[20, 10], [30, 8]])
    expect(summarizeDay([s], exMap).lines[0].text).toBe('2세트 · 보조 최소 20kg × 10')
    expect(summarizeDay([s], exMap, () => 72).lines[0].text).toBe('2세트 · 실제 52kg (체중 72 − 보조 20) × 10')
  })

  it('체중을 알면 추세는 실제 무게이고 높을수록 기록이다', () => {
    const sessions = [session('2026-12-01', [[30, 8]]), session('2026-12-04', [[20, 8]])]
    const bw = (d: string) => bodyWeightOn([w('2026-12-01', 72), w('2026-12-04', 70)], d)
    const pts = exerciseTrend(sessions, ex, bw)
    expect(pts.map(p => p.value)).toEqual([42, 50])
    expect(pts[1].record).toBe(true)
    expect(trendUnit(ex, pts, true).label).toBe('실제 무게 (체중 − 보조)')
    // 체중이 없으면 예전처럼 보조 무게, 적을수록 기록
    const plain = exerciseTrend(sessions, ex)
    expect(plain.map(p => p.value)).toEqual([30, 20])
    expect(trendUnit(ex, plain).label).toBe('보조 무게 (적을수록 좋음)')
  })
})
