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

test('자동 휴식 최대는 종목 종류에 맞춘다', async () => {
  const { defaultRestMax } = await import('./rest')
  const of = (name: string, part = 'back', id = 'custom-1') => defaultRestMax({ id, name, part: part as never })
  expect([of('데드리프트'), of('바벨 스쿼트', 'leg')]).toEqual([300, 300])
  expect(of('벤치프레스', 'chest')).toBe(240)
  expect([of('티바로우'), of('라잉 티바 로우'), of('덤벨 스티프 데드리프트'), of('덤벨 벤치프레스', 'chest'), of('레그프레스', 'leg'), of('랫풀다운')]).toEqual([180, 180, 180, 180, 180, 180])
  expect([of('바벨컬', 'arm'), of('스트레이트암 풀다운'), of('라잉 레그컬', 'leg'), of('사이드 레터럴 레이즈', 'shoulder')]).toEqual([120, 120, 120, 120])
})
