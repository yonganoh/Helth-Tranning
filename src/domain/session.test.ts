import { clampReps, clampWeight, completedItems, initialSets, isStaleSession, partRecency, stepWeight, summarizeDay } from './session'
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
  expect(summarizeDay([s], map)).toEqual({ parts: [], minutes: 0, lines: [] })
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
