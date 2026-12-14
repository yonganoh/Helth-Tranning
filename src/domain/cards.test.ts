import { applyKind, formatVolume, parseRest, restAfter, sessionTotals } from './session'
import type { SetEntry } from './types'

const set = (over: Partial<SetEntry> = {}): SetEntry => ({ weight: 60, reps: 10, sec: null, km: null, done: false, ...over })

describe('restAfter', () => {
  test('세트에 적은 휴식이 있으면 그것, 없으면 종목 휴식', () => {
    expect(restAfter([set({ restSec: 150 }), set()], 0, 90)).toBe(150)
    expect(restAfter([set(), set()], 0, 90)).toBe(90)
  })
  test('다음이 드랍세트면 쉬지 않고, 레스트-포즈면 20초', () => {
    expect(restAfter([set(), set({ kind: 'drop' })], 0, 90)).toBeNull()
    expect(restAfter([set(), set({ kind: 'rest_pause' })], 0, 90)).toBe(20)
  })
})

describe('parseRest', () => {
  test('숫자만 적으면 초, 콜론이 있으면 분:초', () => {
    expect(parseRest('90')).toBe(90)
    expect(parseRest('1:30')).toBe(90)
    expect(parseRest('2:5')).toBe(125)
  })
  test('비었거나 잘못 적으면 null(이전 값 유지), 10초보다 짧으면 10초, 한 시간이 넘으면 한 시간', () => {
    expect(parseRest('')).toBeNull()
    expect(parseRest('abc')).toBeNull()
    expect(parseRest('1:')).toBeNull()
    expect(parseRest('-5')).toBeNull()
    expect(parseRest('0')).toBe(10)
    expect(parseRest('99999')).toBe(3600)
  })
})

describe('applyKind', () => {
  test('탑세트는 하나뿐이라 다른 탑세트는 일반이 된다', () => {
    const out = applyKind([set({ kind: 'top' }), set()], 1, 'top')
    expect(out[0].kind).toBeUndefined()
    expect(out[1].kind).toBe('top')
  })
  test('일반으로 바꾸면 종류와 자동 표시를 지운다', () => {
    const out = applyKind([set({ kind: 'backoff', auto: true })], 0, null)
    expect(out[0]).toEqual(set())
  })
  test('손으로 고른 백오프는 자동 계산하지 않는다', () => {
    expect(applyKind([set({ kind: 'backoff', auto: true })], 0, 'backoff')[0].auto).toBe(false)
    expect(applyKind([set()], 0, 'backoff')[0].auto).toBe(false)
  })
})

describe('sessionTotals', () => {
  test('워밍업을 뺀 세트 수와, 워밍업을 뺀 완료 세트의 무게×횟수 합', () => {
    const items = [
      { exerciseId: 'a', memo: '', sets: [set({ weight: 40, reps: 8, done: true, kind: 'warmup' as const }), set({ done: true }), set()] },
      { exerciseId: 'b', memo: '', sets: [set({ weight: null, reps: 15, done: true })] },
    ]
    expect(sessionTotals(items)).toEqual({ done: 2, total: 3, volume: 600 })
  })
})

test('formatVolume: 1톤 미만은 kg, 넘으면 톤', () => {
  expect(formatVolume(850)).toBe('850kg')
  expect(formatVolume(3240)).toBe('3.2톤')
  expect(formatVolume(0)).toBe('0kg')
})
