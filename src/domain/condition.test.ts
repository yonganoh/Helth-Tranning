import { assess, parseScore, scoreComplete, type Condition } from './condition'

const c = (date: string, v: Partial<Condition>): Condition => ({ date, sleep: null, battery: null, readiness: null, hrv: null, feel: null, ...v })

describe('컨디션 판정', () => {
  test('준비 상태 75 이상이고 낮은 신호가 없으면 좋음', () => {
    const a = assess(c('2026-12-12', { readiness: 82, sleep: 85, battery: 75, hrv: 'balanced', feel: 4 }))
    expect(a).toMatchObject({ level: 'good', holdProgress: false, reasons: [] })
  })
  test('준비 상태 없이도 좋은 신호 3개면 좋음, 아니면 보통', () => {
    expect(assess(c('2026-12-12', { sleep: 85, battery: 75, hrv: 'balanced' })).level).toBe('good')
    expect(assess(c('2026-12-12', { readiness: 60, sleep: 85, battery: 75 })).level).toBe('normal')
  })
  test('낮은 신호 하나 또는 HRV 불균형이면 조금 낮음, 증량 보류', () => {
    const a = assess(c('2026-12-12', { readiness: 62, sleep: 55 }))
    expect(a).toMatchObject({ level: 'caution', holdProgress: true, reasons: ['수면 점수 55 (낮음)'] })
    expect(assess(c('2026-12-12', { readiness: 80, hrv: 'unbalanced' })).level).toBe('caution')
  })
  test('낮은 신호 2개 이상, 준비 상태 25 미만, 몸 느낌 1이면 낮음', () => {
    expect(assess(c('2026-12-12', { sleep: 50, battery: 30 })).level).toBe('low')
    expect(assess(c('2026-12-12', { readiness: 20 })).level).toBe('low')
    expect(assess(c('2026-12-12', { feel: 1 })).level).toBe('low')
    expect(assess(c('2026-12-12', { readiness: 40, hrv: 'low' })).reasons).toEqual(['준비 상태 40 (낮음)', 'HRV 낮음'])
  })
  test('3일째 낮으면 디로드를 권한다 (빈 날에서 멈춘다)', () => {
    const low = { sleep: 50 }
    const prev = [c('2026-12-10', low), c('2026-12-11', low)]
    expect(assess(c('2026-12-12', low), prev).advice.at(-1)).toBe('3일째 컨디션이 낮습니다. 이번 주는 디로드(무게·세트를 줄인 주)를 고려하세요.')
    expect(assess(c('2026-12-12', low), [c('2026-12-10', low)]).advice).toEqual([])
    expect(assess(c('2026-12-01', low), [c('2026-11-29', low), c('2026-11-30', low)]).advice).toHaveLength(1)
  })
})

test('점수 칸 읽기와 다음 칸으로 넘어가기', () => {
  expect(parseScore('85')).toBe(85)
  expect(parseScore('100')).toBe(100)
  expect(parseScore('101')).toBeNull()
  expect(parseScore('')).toBeNull()
  expect(scoreComplete('85')).toBe(true)
  expect(scoreComplete('10')).toBe(false)
  expect(scoreComplete('100')).toBe(true)
  expect(scoreComplete('8')).toBe(false)
})
