import { calibrate, changeOver, suggestForRemaining } from './dietCoach'
import type { Food } from './food'

const food = (id: string, kcal: number, prot: number, serving: number | null = null): Food =>
  ({ id, name: id, maker: '', unit: 'g', kcal, carb: 0, prot, fat: 0, sugar: null, sodium: null, serving, pack: null, kind: 'raw' })
const chicken = food('닭가슴살', 127, 28)
const egg = food('달걀', 145, 13.5)
const rice = food('밥', 143, 2.5)
const shake = food('쉐이크', 380, 75)

describe('남은 목표 채우기 추천', () => {
  test('단백질 비율이 높은 순, 기본 음식은 남은 단백질에 맞춘 양', () => {
    const picks = suggestForRemaining([{ food: chicken, usual: null }, { food: egg, usual: null }, { food: rice, usual: null }], { kcal: 900, prot: 42 })
    expect(picks.map(p => [p.food.id, p.amount])).toEqual([['닭가슴살', 140], ['달걀', 250]])
    expect(picks[0]).toMatchObject({ prot: 39, kcal: 178 })
    // 한 번에 단백질 40g 정도까지만 권한다
    expect(suggestForRemaining([{ food: chicken, usual: null }], { kcal: 2000, prot: 110 })[0].amount).toBe(140)
  })
  test('평소 양이 있으면 그 양, 남은 칼로리를 넘으면 빼거나 줄인다', () => {
    const picks = suggestForRemaining([{ food: shake, usual: 40 }, { food: chicken, usual: null }], { kcal: 160, prot: 40 })
    expect(picks.map(p => [p.food.id, p.amount])).toEqual([['닭가슴살', 140], ['쉐이크', 40]])
  })
  test('단백질을 다 채웠거나 칼로리가 없으면 추천하지 않는다', () => {
    expect(suggestForRemaining([{ food: chicken, usual: null }], { kcal: 900, prot: 3 })).toEqual([])
    expect(suggestForRemaining([{ food: chicken, usual: null }], { kcal: -50, prot: 40 })).toEqual([])
    expect(suggestForRemaining([{ food: chicken, usual: null }], { kcal: null, prot: null })).toEqual([])
  })
})

const day = (i: number) => `2026-11-${String(i).padStart(2, '0')}`

describe('기록으로 본 실제 유지 칼로리', () => {
  // 하루 2,000kcal를 먹고 4주에 1kg 빠짐 → 하루 275kcal 모자람 → 유지 칼로리 약 2,275
  const intake = Array.from({ length: 28 }, (_, i) => ({ date: day(i + 1), kcal: 2000 }))
  const weights = [1, 8, 15, 22, 29].map(d => ({ date: day(Math.min(d, 30)), value: 80 - ((d - 1) / 28) * 1 }))

  test('평균 섭취와 체중 추세로 거꾸로 계산하고, 목표 속도에 맞춰 제안한다', () => {
    const c = calibrate(intake, weights, 'lose')!
    expect(c.tdee).toBe(2280)
    expect(c.avgIntake).toBe(2000)
    expect(c.weeklyKg).toBe(-0.25)
    expect(c.weeklyPct).toBe(-0.3)
    expect(c.pace).toBe('slow')
    // 주 0.5% 감량: 79kg × 0.005 × 7,700 / 7 ≈ 435kcal 덜 먹기
    expect(c.suggestKcal).toBe(1850)
    expect(calibrate(intake, weights, 'keep')!.suggestKcal).toBe(2280)
    expect(calibrate(intake, weights, 'gain')!.pace).toBe('slow')
  })
  test('800kcal 미만인 날(기록을 빼먹은 날)은 뺀다', () => {
    const withGaps = [...intake, ...Array.from({ length: 5 }, (_, i) => ({ date: `2026-10-${20 + i}`, kcal: 300 }))]
    expect(calibrate(withGaps, weights, 'keep')!.loggedDays).toBe(28)
  })
  test('기록이 모자라면 계산하지 않는다', () => {
    expect(calibrate(intake.slice(0, 9), weights, 'keep')).toBeNull()
    expect(calibrate(intake, weights.slice(0, 2), 'keep')).toBeNull()
    expect(calibrate(intake, [day(1), day(3), day(5)].map(date => ({ date, value: 80 })), 'keep')).toBeNull()
  })
})

test('신체 항목 변화', () => {
  expect(changeOver([{ date: day(9), value: 84 }, { date: day(1), value: 86.5 }])).toEqual({ from: 86.5, to: 84, delta: -2.5 })
  expect(changeOver([{ date: day(1), value: 84 }])).toBeNull()
})
