import { effectiveTarget, suggestTarget, type DietProfile } from './dietTarget'

const me: DietProfile = { sex: 'male', age: 35, height: 175, weight: 72, activity: 2, goal: 'lose' }

test('자동 계산: 기초대사량 × 활동 계수에서 감량은 500kcal를 뺀다', () => {
  // 기초대사량 1643.75 × 1.55 = 2547.8 → 감량 2047.8 → 10 단위 2050
  expect(suggestTarget(me)).toEqual({ kcal: 2050, prot: 144, fat: 57, carb: 240 })
})

test('유지는 그대로, 증량은 300kcal를 더하고, 유지일 때 단백질은 1kg당 1.6g', () => {
  expect(suggestTarget({ ...me, goal: 'keep' })).toMatchObject({ kcal: 2550, prot: 115 })
  expect(suggestTarget({ ...me, goal: 'gain' })).toMatchObject({ kcal: 2850, prot: 144 })
})

test('여성 식', () => {
  // 10×60 + 6.25×162 − 5×30 − 161 = 1301.5 × 1.375 = 1789.6 → 1790
  expect(suggestTarget({ sex: 'female', age: 30, height: 162, weight: 60, activity: 1, goal: 'keep' })?.kcal).toBe(1790)
})

test('값이 빠졌거나 말이 안 되면 계산하지 않는다', () => {
  expect(suggestTarget({ ...me, weight: null })).toBeNull()
  expect(suggestTarget({ ...me, age: 0 })).toBeNull()
  expect(suggestTarget({ ...me, height: 2000 })).toBeNull()
})

test('직접 적은 값이 제안보다 먼저다. 비운 칸은 제안을 쓴다', () => {
  // 칼로리만 직접 정하면 지방(25%)과 탄수화물을 그 칼로리에 맞춰 다시 나눈다
  expect(effectiveTarget(me, { kcal: 2300, prot: null, carb: null, fat: null })).toEqual({ kcal: 2300, prot: 144, fat: 64, carb: 287 })
  expect(effectiveTarget(null, { kcal: 2300, prot: 150, carb: null, fat: null })).toEqual({ kcal: 2300, prot: 150, fat: null, carb: null })
  expect(effectiveTarget(null, { kcal: null, prot: null, carb: null, fat: null })).toBeNull()
})
