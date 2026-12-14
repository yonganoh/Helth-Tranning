import {
  setNames,
  clampKm, clampReps, clampSec, clampWeight, completedItems, formatDuration, initialSets, isStaleSession, parseDuration, partRecency,
  sessionTotals, stepWeight, summarizeDay, withReps,
} from './session'
import type { Exercise, Session, SetEntry } from './types'

const ex = (id: string, name: string, part: Exercise['part'], mode: Exercise['mode'] = 'weight_reps'): Exercise => ({
  id, name, nameEn: null, part, mode, restSec: null, featured: true, favorite: false, hidden: false, custom: false, lastUsedAt: null,
  primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
})
const bench = ex('bench', '벤치프레스', 'chest')
const row = ex('row', '바벨로우', 'back')
const pullup = ex('pullup', '턱걸이', 'back', 'reps')
const set = (weight: number | null, reps: number, done: boolean): SetEntry => ({ weight, reps, sec: null, km: null, done })
const session = (date: string, minutes: number, items: Session['items'], ended = true): Session => ({
  id: date + items.length, date, startedAt: 0, endedAt: ended ? minutes * 60000 : null, memo: '', stretchPre: [], stretchPost: [], items,
})
const map = new Map([bench, row, pullup].map(e => [e.id, e]))

test('처음 하는 종목은 3세트, 완료 표시 없음', () => {
  const sets = initialSets(bench, undefined)
  expect(sets).toHaveLength(3)
  expect(sets.every(s => !s.done && s.weight === 0 && s.reps === 10)).toBe(true)
})

test('횟수만 기록하는 종목은 무게가 비어 있다', () => {
  expect(initialSets(pullup, undefined).every(s => s.weight === null && s.reps === 10)).toBe(true)
})

test('지난번 완료한 세트의 수·무게·횟수를 그대로 깔고 완료는 지운다', () => {
  const last = { exerciseId: 'bench', memo: '', sets: [set(60, 10, true), set(62.5, 8, true), set(62.5, 6, false), set(60, 8, true)] }
  const sets = initialSets(bench, last)
  expect(sets.map(s => [s.weight, s.reps, s.done])).toEqual([[60, 10, false], [62.5, 8, false], [60, 8, false]])
})

test('입력 보정', () => {
  expect(clampWeight('')).toBe(0)
  expect(clampWeight(-5)).toBe(0)
  expect(clampWeight('62.5')).toBe(62.5)
  expect(clampWeight('abc')).toBe(0)
  expect(clampWeight(null)).toBe(0)
  expect(clampReps(0)).toBe(1)
  expect(clampReps('7.9')).toBe(7)
  expect(clampReps('x')).toBe(1)
  expect(clampReps(-3)).toBe(1)
})

test('stepWeight는 0 아래로 가지 않고 소수 오차가 없다', () => {
  expect(stepWeight(2.5, -1, 5)).toBe(0)
  expect(stepWeight(60, 1, 2.5)).toBe(62.5)
  expect(stepWeight(0.1 + 0.2, 1, 1)).toBe(1.3)
})

test('completedItems는 완료 세트가 있는 종목만, 완료 세트만 남긴다', () => {
  const s = session('2026-11-28', 10, [
    { exerciseId: 'bench', memo: '', sets: [set(60, 10, true), set(60, 8, false)] },
    { exerciseId: 'row', memo: '', sets: [set(50, 10, false)] },
  ])
  expect(completedItems(s)).toEqual([{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }])
})

test('완료 세트가 없는 종목은 요약에서 빠진다', () => {
  const s = session('2026-11-28', 52, [
    { exerciseId: 'bench', memo: '', sets: [set(60, 10, true), set(62.5, 8, true), set(60, 8, false)] },
    { exerciseId: 'row', memo: '', sets: [set(50, 10, false)] },
  ])
  const d = summarizeDay([s], map)
  expect(d.parts).toEqual(['chest'])
  expect(d.minutes).toBe(52)
  expect(d.lines).toEqual([{ exerciseId: 'bench', name: '벤치프레스', text: '2세트 · 최고 62.5kg × 8' }])
})

test('횟수만 기록하는 종목의 요약', () => {
  const s = session('2026-11-28', 5, [{ exerciseId: 'pullup', memo: '', sets: [set(null, 8, true), set(null, 10, true)] }])
  expect(summarizeDay([s], map).lines[0].text).toBe('2세트 · 최고 10회')
})

test('같은 날 두 건은 부위를 중복 없이 합치고 시간은 더한다', () => {
  const a = session('2026-11-28', 30, [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }])
  const b = session('2026-11-28', 20, [
    { exerciseId: 'row', memo: '', sets: [set(50, 10, true)] },
    { exerciseId: 'bench', memo: '', sets: [set(40, 12, true)] },
  ])
  const d = summarizeDay([a, b], map)
  expect(d.parts).toEqual(['chest', 'back'])
  expect(d.minutes).toBe(50)
  expect(d.lines).toHaveLength(3)
})

test('진행 중인 운동은 요약에 넣지 않는다', () => {
  const s = session('2026-11-28', 0, [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }], false)
  expect(summarizeDay([s], map)).toEqual({ parts: [], minutes: 0, lines: [], stretchPre: 0, stretchPost: 0 })
})

test('목록에 없는 종목은 삭제된 종목으로 표시한다', () => {
  const s = session('2026-11-28', 5, [{ exerciseId: 'gone', memo: '', sets: [set(10, 10, true)] }])
  const d = summarizeDay([s], map)
  expect(d.lines[0].name).toBe('삭제된 종목')
  expect(d.parts).toEqual([])
})

test('partRecency: 한 적 없으면 null, 오늘 했으면 0', () => {
  const a = session('2026-11-25', 30, [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }])
  const b = session('2026-11-28', 30, [{ exerciseId: 'row', memo: '', sets: [set(50, 10, true)] }])
  const c = session('2026-11-20', 30, [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }])
  const r = partRecency([a, b, c], map, '2026-11-28')
  expect(r.chest).toBe(3)
  expect(r.back).toBe(0)
  expect(r.leg).toBeNull()
})

test('자정을 막 넘긴 운동은 끝내지 않은 지난 운동으로 보지 않는다', () => {
  const s = { ...session('2026-11-27', 0, [], false), startedAt: new Date(2026, 10, 27, 23, 40).getTime() }
  expect(isStaleSession(s, new Date(2026, 10, 28, 0, 2).getTime())).toBe(false)
  expect(isStaleSession(s, new Date(2026, 10, 28, 9, 0).getTime())).toBe(true)
})

test('같은 날이면 오래 지나도 지난 운동이 아니다', () => {
  const s = { ...session('2026-11-28', 0, [], false), startedAt: new Date(2026, 10, 28, 7, 0).getTime() }
  expect(isStaleSession(s, new Date(2026, 10, 28, 22, 0).getTime())).toBe(false)
})

const plank = ex('plank', '플랭크', 'core', 'time')
const run = ex('run', '러닝머신', 'cardio', 'time_distance')
const timed = (sec: number, km: number | null = null, done = true): SetEntry => ({ weight: null, reps: null, sec, km, done })
const map2 = new Map([plank, run, pullup].map(e => [e.id, e]))

test('시간 종목은 처음에 30초 3세트, 유산소는 빈 한 줄로 시작한다', () => {
  expect(initialSets(plank, undefined).map(s => [s.sec, s.reps, s.weight])).toEqual([[30, null, null], [30, null, null], [30, null, null]])
  expect(initialSets(run, undefined)).toEqual([{ weight: null, reps: null, sec: 0, km: null, done: false }])
})

test('유산소는 지난 기록을 깔지 않는다', () => {
  const last = { exerciseId: 'run', memo: '', sets: [timed(1800, 5)] }
  expect(initialSets(run, last)).toEqual([{ weight: null, reps: null, sec: 0, km: null, done: false }])
})

test('시간 입력은 분:초, 분, 시:분:초를 받는다', () => {
  expect(parseDuration('32:10')).toBe(1930)
  expect(parseDuration('32')).toBe(1920)
  expect(parseDuration('1:05:00')).toBe(3900)
  expect(parseDuration('')).toBe(0)
  expect(parseDuration('abc')).toBe(0)
  expect(parseDuration('-5')).toBe(0)
})

test('시간 표시', () => {
  expect(formatDuration(1930)).toBe('32:10')
  expect(formatDuration(45)).toBe('0:45')
  expect(formatDuration(3900)).toBe('1:05:00')
})

test('초와 거리 보정', () => {
  expect(clampSec('45.7')).toBe(45)
  expect(clampSec(-1)).toBe(0)
  expect(clampSec('x')).toBe(0)
  expect(clampKm('5.256')).toBe(5.26)
  expect(clampKm('')).toBeNull()
  expect(clampKm(-2)).toBeNull()
  expect(clampKm('0')).toBeNull()
})

test('시간 종목과 유산소의 요약', () => {
  const s = session('2026-11-28', 40, [
    { exerciseId: 'plank', memo: '', sets: [timed(45), timed(60)] },
    { exerciseId: 'run', memo: '', sets: [timed(1930, 5.2)] },
  ])
  const d = summarizeDay([s], map2)
  expect(d.parts).toEqual(['core', 'cardio'])
  expect(d.lines.map(l => l.text)).toEqual(['2세트 · 최고 1:00', '32:10 · 5.2km'])
})

test('거리를 비운 유산소는 시간만 보여 준다', () => {
  const s = session('2026-11-28', 20, [{ exerciseId: 'run', memo: '', sets: [timed(900, null)] }])
  expect(summarizeDay([s], map2).lines[0].text).toBe('15:00')
})

test('추가 중량을 단 맨몸 운동의 요약', () => {
  const s = session('2026-11-28', 5, [{ exerciseId: 'pullup', memo: '', sets: [set(10, 8, true), set(10, 6, true)] }])
  expect(summarizeDay([s], map2).lines[0].text).toBe('2세트 · 최고 8회 (+10kg)')
})

test('그날 한 스트레칭 수를 전·후로 센다', () => {
  const a = { ...session('2026-11-28', 30, [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] }]), stretchPre: ['x', 'y'], stretchPost: ['z'] }
  const b = { ...session('2026-11-28', 10, [{ exerciseId: 'row', memo: '', sets: [set(50, 10, true)] }]), stretchPost: ['z', 'w'] }
  const d = summarizeDay([a, b], map)
  expect([d.stretchPre, d.stretchPost]).toEqual([2, 3])
})

test('소수점을 쉼표로 적어도 받는다', () => {
  expect(clampWeight('62,5')).toBe(62.5)
  expect(clampKm('5,2')).toBe(5.2)
})

describe('워밍업 세트', () => {
  const warm = (weight: number, reps: number): SetEntry => ({ ...set(weight, reps, true), kind: 'warmup' })
  const top = (weight: number, reps: number): SetEntry => ({ ...set(weight, reps, true), kind: 'top' })

  test('요약의 세트 수와 최고 무게에서 워밍업을 뺀다', () => {
    const s = session('2026-11-28', 30, [{ exerciseId: 'bench', memo: '', sets: [warm(100, 3), top(80, 6), set(72.5, 9, true)] }])
    expect(summarizeDay([s], map).lines[0].text).toBe('2세트 · 최고 80kg × 6')
  })

  test('워밍업만 한 종목은 요약에 나오지 않는다', () => {
    const s = session('2026-11-28', 30, [{ exerciseId: 'bench', memo: '', sets: [warm(40, 8)] }])
    expect(summarizeDay([s], map).lines).toEqual([])
  })

  test('다음에 지난 값을 깔 때 워밍업은 빼고 세트 종류는 지운다', () => {
    const last = { exerciseId: 'bench', memo: '', sets: [warm(40, 8), top(80, 6), { ...set(72.5, 9, true), kind: 'backoff' as const }] }
    expect(initialSets(bench, last)).toEqual([set(80, 6, false), set(72.5, 9, false)])
  })
})

describe('계획보다 적게 하면 실패 세트', () => {
  // 완료한 세트의 횟수를 줄일 때만 실패다
  const base: SetEntry = { weight: 60, reps: 10, sec: null, km: null, done: true }
  test('완료 전에 횟수를 바꾸면 계획을 고친 것이라 실패가 아니다', () => {
    const todo = { ...base, done: false }
    expect(withReps(todo, 8)).toEqual({ reps: 8, target: undefined, failed: undefined })
  })
  test('채워 둔 횟수보다 적게 적으면 실패로 바뀌고 계획 횟수를 남긴다', () => {
    expect(withReps(base, 7)).toEqual({ reps: 7, target: 10, failed: true })
  })
  test('실패를 직접 고른 세트는 완료 전이어도 계획 횟수를 남긴다', () => {
    const chosen = { ...base, done: false, target: 10, failed: true }
    expect(withReps(chosen, 7)).toEqual({ reps: 7, target: 10, failed: true })
    expect(withReps(chosen, 10)).toEqual({ reps: 10, target: undefined, failed: undefined })
  })
  test('다시 고쳐도 처음 계획 횟수를 기준으로 본다', () => {
    const failed = { ...base, ...withReps(base, 7) }
    expect(withReps(failed, 8)).toEqual({ reps: 8, target: 10, failed: true })
  })
  test('계획만큼 또는 더 하면 실패가 풀린다', () => {
    const failed = { ...base, ...withReps(base, 7) }
    expect(withReps(failed, 10)).toEqual({ reps: 10, target: undefined, failed: undefined })
    expect(withReps(base, 12)).toEqual({ reps: 12, target: undefined, failed: undefined })
  })
  test('다음 운동에는 실패한 횟수 대신 계획 횟수를 깐다', () => {
    const ex = { mode: 'weight_reps' } as Exercise
    const last = { exerciseId: 'e', memo: '', sets: [{ ...base, reps: 7, target: 10, failed: true, done: true }] }
    expect(initialSets(ex, last)).toEqual([{ ...base, reps: 10, done: false }])
  })
})

describe('보조 무게 × 횟수 (어시스트 풀업)', () => {
  const assist = ex('assist', '어시스트 풀업', 'back', 'assist_reps')
  const amap = new Map([[assist.id, assist], [bench.id, bench]])
  test('처음 하면 보조 무게 0, 10회로 깐다', () => {
    expect(initialSets(assist, undefined).every(s => s.weight === 0 && s.reps === 10)).toBe(true)
  })
  test('요약은 보조가 가장 적은 세트를 보여 준다', () => {
    const s = session('2026-12-09', 20, [{ exerciseId: 'assist', memo: '', sets: [set(30, 8, true), set(20, 6, true), set(25, 8, true)] }])
    expect(summarizeDay([s], amap).lines[0].text).toBe('3세트 · 보조 최소 20kg × 6')
  })
  test('보조 무게는 볼륨에 넣지 않는다', () => {
    const items = [
      { exerciseId: 'assist', memo: '', sets: [set(30, 8, true)] },
      { exerciseId: 'bench', memo: '', sets: [set(60, 10, true)] },
    ]
    expect(sessionTotals(items, amap).volume).toBe(600)
  })
})

test('세트 이름: 워밍업은 따로, 나머지는 워밍업을 뺀 번호', () => {
  const s = (kind?: 'warmup' | 'top' | 'backoff') => ({ weight: 50, reps: 5, sec: null, km: null, done: false, ...(kind ? { kind } : {}) })
  expect(setNames([s('warmup'), s('warmup'), s('top'), s('backoff'), s('backoff')])).toEqual(['워밍업 1', '워밍업 2', '1세트', '2세트', '3세트'])
  expect(setNames([s(), s('warmup'), s()])).toEqual(['1세트', '워밍업', '2세트'])
})
