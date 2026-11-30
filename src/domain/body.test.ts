import { metricSummary } from './body'
import type { BodyEntry } from './types'

const e = (date: string, value: number): BodyEntry => ({ id: date, metricId: 'weight', date, value })

test('가장 최근 값과, 기간 안 첫 값 대비 변화를 준다', () => {
  const entries = [e('2026-11-20', 72.9), e('2026-10-01', 74.2), e('2026-11-27', 72.4), e('2026-11-03', 73.5)]
  expect(metricSummary(entries, '2026-11-01')).toEqual({ latest: 72.4, latestDate: '2026-11-27', delta: -1.1 })
})

test('기간 안에 값이 하나뿐이면 변화는 없다', () => {
  expect(metricSummary([e('2026-10-01', 74.2), e('2026-11-27', 72.4)], '2026-11-01')).toEqual({
    latest: 72.4, latestDate: '2026-11-27', delta: null,
  })
})

test('기록이 없으면 null이다', () => {
  expect(metricSummary([], '2026-11-01')).toBeNull()
})
