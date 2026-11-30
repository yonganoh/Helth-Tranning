import { DEFAULT_SETTINGS } from './parts'
import { effectiveRest, formatClock, remainingSec } from './rest'
import type { Exercise } from './types'

const bench: Exercise = {
  id: 'bench', name: '벤치프레스', nameEn: null, part: 'chest', mode: 'weight_reps', restSec: null,
  featured: true, favorite: false, hidden: false, custom: false, lastUsedAt: null,
  primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
}

test('종목 값이 없으면 기본값을 쓴다', () => {
  expect(effectiveRest(bench, DEFAULT_SETTINGS)).toBe(90)
  expect(effectiveRest({ ...bench, restSec: 120 }, DEFAULT_SETTINGS)).toBe(120)
})

test('remainingSec는 올림하고 0 아래로 가지 않는다', () => {
  expect(remainingSec(10_000, 9_100)).toBe(1)
  expect(remainingSec(10_000, 8_000)).toBe(2)
  expect(remainingSec(10_000, 12_000)).toBe(0)
})

test('formatClock', () => {
  expect(formatClock(90)).toBe('1:30')
  expect(formatClock(5)).toBe('0:05')
  expect(formatClock(600)).toBe('10:00')
})
