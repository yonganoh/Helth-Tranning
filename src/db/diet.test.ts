import { resetDb } from '@/test/fixtures'
import type { FoodFile } from '@/domain/food'
import { db } from './db'
import {
  addMeal, addMealItem, copyMealTo, deleteMeal, deleteMyFood, getDietPrefs, getFoods, mealsBetween, mealsOn, recentFoods, removeMealItem,
  saveMyFood, renameMyFood, saveMealSet, toggleFavorite, updateMeal, updateMealItem, _resetFoodCache, copyDayTo, markEaten,
} from './diet'

const file: FoodFile = {
  source: 's', version: '2026-11-30',
  foods: [
    ['R1', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null],
    ['P1', '바나나우유', '빙그레', 66, 11, 2.5, 1.4, 10, 50, 1, 240, 240],
  ],
}

let fetched = 0
beforeEach(async () => {
  await resetDb()
  _resetFoodCache()
  fetched = 0
  globalThis.fetch = vi.fn(async () => {
    fetched++
    return new Response(JSON.stringify(file))
  }) as typeof fetch
})

describe('음식 데이터', () => {
  test('처음에는 받아 와서 폰에 저장하고, 다음부터는 저장한 것을 쓴다', async () => {
    expect((await getFoods('2026-11-30')).map(f => f.id)).toEqual(['R1', 'P1'])
    expect(fetched).toBe(1)
    _resetFoodCache()
    expect(await getFoods('2026-11-30')).toHaveLength(2)
    expect(fetched).toBe(1)
  })

  test('새 버전이 나오면 다시 받는다', async () => {
    await getFoods('2026-11-30')
    _resetFoodCache()
    file.version = '2026-12-31'
    await getFoods('2026-12-31')
    expect(fetched).toBe(2)
    file.version = '2026-11-30'
  })

  test('받지 못하면 이유를 알려 준다', async () => {
    globalThis.fetch = vi.fn(async () => new Response('x', { status: 404 })) as typeof fetch
    await expect(getFoods('2026-11-30')).rejects.toThrow('음식 데이터를 받지 못했습니다')
  })
})

describe('끼니', () => {
  const chicken = { foodId: 'R1', name: '닭고기_가슴살_생것', unit: 'g' as const, amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } }

  test('끼니는 개수 제한 없이 만들고 시각 순으로 나온다', async () => {
    await addMeal('2026-11-28', 19 * 60)
    await addMeal('2026-11-28', 10 * 60 + 40)
    await addMeal('2026-11-28', 15 * 60, '운동 전')
    await addMeal('2026-11-27', 8 * 60)
    const meals = await mealsOn('2026-11-28')
    expect(meals.map(m => [m.at, m.name])).toEqual([[640, ''], [900, '운동 전'], [1140, '']])
  })

  test('음식을 넣고, 양을 고치고, 빼기', async () => {
    const m = await addMeal('2026-11-28', 600)
    await addMealItem(m.id, chicken)
    await addMealItem(m.id, { ...chicken, amount: 50 })
    await updateMealItem(m.id, 0, 200)
    await removeMealItem(m.id, 1)
    expect((await mealsOn('2026-11-28'))[0].items.map(i => i.amount)).toEqual([200])
  })

  test('먹은 양은 음식마다 기억해 다음에 기본값이 된다', async () => {
    const m = await addMeal('2026-11-28', 600)
    await addMealItem(m.id, { ...chicken, amount: 180 })
    expect((await getDietPrefs()).lastAmount.R1).toBe(180)
  })

  test('끼니 이름과 시각을 고치고, 지울 수 있다', async () => {
    const m = await addMeal('2026-11-28', 600)
    await updateMeal(m.id, { name: '늦은 아침', at: 630 })
    expect((await mealsOn('2026-11-28'))[0]).toMatchObject({ name: '늦은 아침', at: 630 })
    await deleteMeal(m.id)
    expect(await mealsOn('2026-11-28')).toEqual([])
  })

  test('지난 끼니를 다른 날로 통째로 복사한다', async () => {
    const m = await addMeal('2026-11-27', 600, '도시락')
    await addMealItem(m.id, chicken)
    const copy = await copyMealTo(m.id, '2026-11-28', 720, '2026-11-28')
    expect(copy.id).not.toBe(m.id)
    expect((await mealsOn('2026-11-28'))[0]).toMatchObject({ name: '도시락', at: 720, items: [chicken] })
    expect(await mealsOn('2026-11-27')).toHaveLength(1)
  })

  test('기간의 끼니를 날짜 순으로 준다', async () => {
    await addMeal('2026-11-28', 600)
    await addMeal('2026-11-01', 600)
    await addMeal('2026-10-31', 600)
    expect((await mealsBetween('2026-11-01', '2026-11-30')).map(m => m.date)).toEqual(['2026-11-01', '2026-11-28'])
  })

  test('최근에 먹은 음식을 겹치지 않게 최근 것부터 준다', async () => {
    const a = await addMeal('2026-11-27', 600)
    await addMealItem(a.id, chicken)
    const b = await addMeal('2026-11-28', 600)
    await addMealItem(b.id, { ...chicken, foodId: 'P1', name: '바나나우유' })
    await addMealItem(b.id, chicken)
    expect((await recentFoods(10)).map(i => i.foodId)).toEqual(['R1', 'P1'])
  })
})

describe('즐겨찾기와 내 음식', () => {
  test('즐겨찾기를 켜고 끈다', async () => {
    await toggleFavorite('P1')
    expect((await getDietPrefs()).favorites).toEqual(['P1'])
    await toggleFavorite('P1')
    expect((await getDietPrefs()).favorites).toEqual([])
  })

  test('내 음식을 만들고 고치고 지운다. 지워도 이미 넣은 끼니의 값은 남는다', async () => {
    const mine = await saveMyFood({ name: ' 내 도시락 ', unit: 'g', serving: 400, ingredients: null, kcal: 150, carb: 15, prot: 12, fat: 4, sugar: null, sodium: null })
    expect(mine.name).toBe('내 도시락')
    const m = await addMeal('2026-11-28', 600)
    await addMealItem(m.id, { foodId: mine.id, name: mine.name, unit: 'g', amount: 400, per100: mine })
    await saveMyFood({ ...mine, kcal: 200 })
    expect((await db.myFoods.get(mine.id))?.kcal).toBe(200)
    await deleteMyFood(mine.id)
    expect(await db.myFoods.count()).toBe(0)
    expect((await mealsOn('2026-11-28'))[0].items[0].per100.kcal).toBe(150)
  })
})

describe('음식 데이터 받기의 예외', () => {
  test('폰 저장 공간이 모자라 저장에 실패해도 받은 데이터는 쓴다', async () => {
    const put = db.kv.put.bind(db.kv)
    const spy = vi.spyOn(db.kv, 'put').mockImplementation(((row: { key: string }) => {
      if (row.key === 'foodData') return Promise.reject(new Error('QuotaExceededError'))
      return put(row as never)
    }) as never)
    expect(await getFoods('2026-11-30')).toHaveLength(2)
    spy.mockRestore()
  })

  test('받은 파일의 버전이 앱이 기대한 것과 달라도 매번 다시 받지 않는다', async () => {
    file.version = '2026-10-01'
    await getFoods('2026-11-30')
    _resetFoodCache()
    await getFoods('2026-11-30')
    expect(fetched).toBe(1)
    file.version = '2026-11-30'
  })

  test('주소에 버전을 붙여 옛 파일이 브라우저에 남아 있어도 새 파일을 받는다', async () => {
    await getFoods('2026-11-30')
    expect(String(vi.mocked(globalThis.fetch).mock.calls[0][0])).toMatch(/foods\.json\?v=2026-11-30$/)
  })
})

describe('식단 계획', () => {
  const egg = { foodId: 'D2', name: '달걀후라이', unit: 'g' as const, amount: 50, per100: { kcal: 190, carb: 1, prot: 13, fat: 15, sugar: null, sodium: 210 } }
  const rice = { foodId: 'D3', name: '현미밥', unit: 'g' as const, amount: 210, per100: { kcal: 150, carb: 33, prot: 3, fat: 1, sugar: null, sodium: 2 } }
  const TODAY = '2026-12-02'

  test('계획 음식은 지난번 양과 최근 음식에 남지 않는다', async () => {
    const m = await addMeal('2026-12-03', 600)
    await addMealItem(m.id, { ...egg, planned: true })
    expect((await getDietPrefs()).lastAmount.D2).toBeUndefined()
    expect(await recentFoods(10)).toEqual([])
  })

  test('먹음 체크는 한 음식씩 또는 끼니 전체로 한다', async () => {
    const m = await addMeal(TODAY, 600)
    await addMealItem(m.id, { ...egg, planned: true })
    await addMealItem(m.id, { ...rice, planned: true })
    await markEaten(m.id, 0)
    expect((await mealsOn(TODAY))[0].items.map(i => Boolean(i.planned))).toEqual([false, true])
    expect((await getDietPrefs()).lastAmount.D2).toBe(50)
    await markEaten(m.id, 'all')
    expect((await mealsOn(TODAY))[0].items.map(i => Boolean(i.planned))).toEqual([false, false])
  })

  test('복사: 먹지 않은 계획 음식은 계획으로 남고, 먹은 음식은 미래로 가면 계획, 오늘로 가면 먹은 것', async () => {
    const m = await addMeal('2026-12-01', 600)
    await addMealItem(m.id, egg)
    await addMealItem(m.id, { ...rice, planned: true })
    const toToday = await copyMealTo(m.id, TODAY, 700, TODAY)
    expect(toToday.items.map(i => Boolean(i.planned))).toEqual([false, true])
    const toTomorrow = await copyMealTo(m.id, '2026-12-03', 700, TODAY)
    expect(toTomorrow.items.map(i => Boolean(i.planned))).toEqual([true, true])
  })

  test('하루 식단 전체를 다른 날로 같은 규칙으로 복사한다', async () => {
    const a = await addMeal('2026-12-01', 600, '아침')
    await addMealItem(a.id, egg)
    const b = await addMeal('2026-12-01', 780, '점심')
    await addMealItem(b.id, rice)
    await copyDayTo('2026-12-01', '2026-12-03', TODAY)
    const copied = await mealsOn('2026-12-03')
    expect(copied.map(x => [x.name, x.at])).toEqual([['아침', 600], ['점심', 780]])
    expect(copied.flatMap(x => x.items).every(i => i.planned)).toBe(true)
    expect(await mealsOn('2026-12-01')).toHaveLength(2)
  })
})

test('내 음식 이름을 고치면 저장해 둔 끼니 세트 안의 이름도 바뀐다', async () => {
  await resetDb()
  const food = await saveMyFood({ name: '프로틴 쉐이크', unit: 'g', serving: 30, ingredients: null, kcal: 400, carb: 10, prot: 80, fat: 5, sugar: null, sodium: null })
  const item = { foodId: food.id, name: food.name, unit: 'g' as const, amount: 30, per100: { kcal: 400, carb: 10, prot: 80, fat: 5, sugar: null, sodium: null } }
  await saveMealSet('아침', [item])
  await renameMyFood(food.id, '프로틴 셰이크')
  expect((await getDietPrefs()).mealSets[0].items[0].name).toBe('프로틴 셰이크')
})
