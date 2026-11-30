import { dateKey, daysBetween } from './date'

test('dateKey는 현지 날짜를 쓴다', () => {
  expect(dateKey(new Date(2026, 10, 28, 23, 59).getTime())).toBe('2026-11-28')
  expect(dateKey(new Date(2026, 10, 29, 0, 1).getTime())).toBe('2026-11-29')
})

test('dateKey는 한 자리 월·일을 두 자리로 채운다', () => {
  expect(dateKey(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05')
})

test('daysBetween', () => {
  expect(daysBetween('2026-11-25', '2026-11-28')).toBe(3)
  expect(daysBetween('2026-11-28', '2026-11-28')).toBe(0)
  expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3)
})
