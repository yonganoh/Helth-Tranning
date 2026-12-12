import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { _pendingFoods, _resetFoodCache, addMeal, addMealItem, getDietPrefs, mealsOn } from '@/db/diet'
import { saveDietTarget } from '@/db/dietTarget'
import type { FoodFile } from '@/domain/food'
import { renderAt, resetDb } from '@/test/fixtures'
import { DietPage } from './DietPage'

const file: FoodFile = {
  source: 's', version: 'test',
  foods: [
    ['R1', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null],
    ['D1', '김치찌개_돼지고기', '', 60, 3, 4.5, 3.2, 1, 400, 0, null, 600],
    ['P1', '바나나우유', '빙그레', 66, 11, 2.5, 1.4, 10, 50, 1, 240, 240],
  ],
}
vi.mock('@/data/foodVersion', () => ({ FOOD_DATA_VERSION: 'test' }))

const chicken = { foodId: 'R1', name: '닭고기_가슴살_생것', unit: 'g' as const, amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } }

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 10, 40))
  await resetDb()
  _resetFoodCache()
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(file))) as typeof fetch
})
afterEach(async () => {
  // 화면을 먼저 내리고, 받는 중이던 음식 데이터와 남은 저장이 끝난 뒤에 다음 테스트가 저장소를 지우게 한다
  cleanup()
  await _pendingFoods()
  await new Promise(r => setTimeout(r, 20))
  vi.useRealTimers()
})

test('오늘 날짜로 열리고, 끼니가 없으면 안내한다', async () => {
  renderAt(<DietPage />, '/diet')
  expect(await screen.findByRole('heading', { name: '11월 28일 (토)' })).toBeInTheDocument()
  expect(await screen.findByText('아직 기록한 끼니가 없습니다. 「끼니 추가」를 눌러 시작하세요.')).toBeInTheDocument()
})

test('끼니는 누를 때마다 지금 시각으로 하나씩 생기고 순서와 시각으로 보인다', async () => {
  renderAt(<DietPage />, '/diet')
  await userEvent.click(await screen.findByRole('button', { name: '끼니 추가' }))
  vi.setSystemTime(new Date(2026, 10, 28, 15, 10))
  await userEvent.click(screen.getByRole('button', { name: '끼니 추가' }))
  expect(await screen.findByRole('region', { name: '1끼 · 10:40' })).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: '2끼 · 15:10' })).toBeInTheDocument()
  expect(await mealsOn('2026-11-28')).toHaveLength(2)
})

test('음식을 검색해 양을 정하고 넣으면 끼니와 하루 합계에 나온다', async () => {
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  const meal = await screen.findByRole('region', { name: '1끼 · 10:40' })
  await userEvent.click(within(meal).getByRole('button', { name: '음식 추가' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: '음식 검색' }), '가슴살')
  await userEvent.click(await screen.findByRole('button', { name: /^닭고기 가슴살 생것.*kcal/ }))
  const dialog = await screen.findByRole('dialog', { name: '닭고기 가슴살 생것' })
  const amount = within(dialog).getByLabelText('양')
  expect(amount).toHaveValue('100')
  await userEvent.clear(amount)
  await userEvent.type(amount, '150')
  expect(within(dialog).getByText('159kcal · 탄 0g · 단 34.5g · 지 1.8g')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: '추가' }))
  // (닫히는 창의 애니메이션이 테스트에서는 끝나지 않아 화면이 가려진 것으로 보이므로, 글자로 확인한다)
  expect(await within(meal).findByText('150g · 159kcal')).toBeInTheDocument()
  expect(screen.getByText('159kcal', { selector: 'section[aria-label="하루 합계"] p' })).toBeInTheDocument()
})

test('1인분 같은 단위로 양을 적을 수 있다', async () => {
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '음식 추가' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: '음식 검색' }), '김치찌개')
  await userEvent.click(await screen.findByRole('button', { name: /^김치찌개 돼지고기.*kcal/ }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByLabelText('단위')).toHaveValue('600')
  expect(within(dialog).getByLabelText('양')).toHaveValue('1')
  const amount = within(dialog).getByLabelText('양')
  await userEvent.clear(amount)
  await userEvent.type(amount, '0.5')
  await userEvent.click(within(dialog).getByRole('button', { name: '추가' }))
  await waitFor(async () => expect((await mealsOn('2026-11-28'))[0].items[0].amount).toBe(300))
})

test('검색어가 없으면 즐겨찾기와 최근에 먹은 음식이 먼저 나온다', async () => {
  const m = await addMeal('2026-11-27', 600)
  await addMealItem(m.id, chicken)
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '음식 추가' }))
  const recent = await screen.findByRole('region', { name: '최근에 먹은 음식' })
  expect(within(recent).getByRole('button', { name: /^닭고기 가슴살 생것.*kcal/ })).toBeInTheDocument()
  await userEvent.type(screen.getByRole('searchbox', { name: '음식 검색' }), '바나나')
  await userEvent.click(await screen.findByRole('button', { name: '바나나우유 즐겨찾기' }))
  await waitFor(async () => expect((await getDietPrefs()).favorites).toEqual(['P1']))
  await userEvent.clear(screen.getByRole('searchbox', { name: '음식 검색' }))
  expect(await screen.findByRole('region', { name: '즐겨찾기' })).toBeInTheDocument()
})

test('먹은 적 있는 음식은 지난번 양이 기본이다', async () => {
  const m = await addMeal('2026-11-27', 600)
  await addMealItem(m.id, { ...chicken, amount: 180 })
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '음식 추가' }))
  await userEvent.click(within(await screen.findByRole('region', { name: '최근에 먹은 음식' })).getByRole('button', { name: /^닭고기 가슴살 생것.*kcal/ }))
  expect(within(await screen.findByRole('dialog')).getByLabelText('양')).toHaveValue('180')
})

test('넣은 음식을 눌러 양을 고치거나 뺀다', async () => {
  const m = await addMeal('2026-11-28', 640)
  await addMealItem(m.id, chicken)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(await screen.findByRole('button', { name: /닭고기 가슴살 생것 150g/ }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.clear(within(dialog).getByLabelText('양'))
  await userEvent.type(within(dialog).getByLabelText('양'), '200')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await mealsOn('2026-11-28'))[0].items[0].amount).toBe(200))
  await userEvent.click(await screen.findByRole('button', { name: /닭고기 가슴살 생것 200g/ }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '빼기' }))
  await waitFor(async () => expect((await mealsOn('2026-11-28'))[0].items).toEqual([]))
})

test('끼니 이름과 시각을 고치면 순서가 다시 맞춰진다', async () => {
  await addMeal('2026-11-28', 640)
  await addMeal('2026-11-28', 900)
  renderAt(<DietPage />, '/diet')
  const second = await screen.findByRole('region', { name: '2끼 · 15:00' })
  await userEvent.click(within(second).getByRole('button', { name: '끼니 고치기' }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.type(within(dialog).getByLabelText('끼니 이름'), '늦은 아침')
  const time = within(dialog).getByLabelText('먹은 시각')
  await userEvent.clear(time)
  await userEvent.type(time, '09:30')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await screen.findByRole('region', { name: '늦은 아침 · 9:30' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: '2끼 · 10:40' })).toBeInTheDocument()
})

test('끼니를 지우려면 확인을 거친다', async () => {
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '끼니 고치기' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '끼니 지우기' }))
  expect(await mealsOn('2026-11-28')).toHaveLength(1)
  await userEvent.click(within(await screen.findByRole('dialog', { name: '이 끼니를 지울까요?' })).getByRole('button', { name: '지우기' }))
  await waitFor(async () => expect(await mealsOn('2026-11-28')).toHaveLength(0))
})

test('지난 날로 가서 끼니를 보고, 그 끼니를 오늘 다시 먹기로 넣는다', async () => {
  const m = await addMeal('2026-11-27', 600, '도시락')
  await addMealItem(m.id, chicken)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(await screen.findByRole('button', { name: '이전 날' }))
  expect(await screen.findByRole('heading', { name: '11월 27일 (금)' })).toBeInTheDocument()
  await userEvent.click(within(await screen.findByRole('region', { name: '도시락 · 10:00' })).getByRole('button', { name: '오늘 다시 먹기' }))
  await waitFor(async () => expect((await mealsOn('2026-11-28')).map(x => [x.name, x.at, x.items.length])).toEqual([['도시락', 640, 1]]))
})

test('주소의 날짜로 연다', async () => {
  renderAt(<DietPage />, '/diet?date=2026-11-20')
  expect(await screen.findByRole('heading', { name: '11월 20일 (금)' })).toBeInTheDocument()
})

test('목표가 있으면 하루 합계를 목표와 함께 보여 주고, 넘으면 넘은 양을 알려 준다', async () => {
  await saveDietTarget({ profile: null, manual: { kcal: 200, prot: 30, carb: null, fat: null } })
  const m = await addMeal('2026-11-28', 640)
  await addMealItem(m.id, chicken)
  renderAt(<DietPage />, '/diet')
  const totals = await screen.findByRole('region', { name: '하루 합계' })
  expect(await within(totals).findByText('159 / 200kcal')).toBeInTheDocument()
  expect(within(totals).getByText('단백질 34.5 / 30g (4.5g 넘음)')).toBeInTheDocument()
})

test('음식 데이터를 받지 못하면 이유를 보여 주고 다시 해 볼 수 있다', async () => {
  globalThis.fetch = vi.fn(async () => new Response('x', { status: 500 })) as typeof fetch
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '음식 추가' }))
  expect(await screen.findByText('음식 데이터를 받지 못했습니다 (500). 잠시 뒤 다시 해 보세요.')).toBeInTheDocument()
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(file))) as typeof fetch
  await userEvent.click(screen.getByRole('button', { name: '다시 받기' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: '음식 검색' }), '바나나')
  expect(await screen.findByRole('button', { name: /^바나나우유.*kcal/ })).toBeInTheDocument()
})

test('데이터에 없는 음식은 영양 성분을 직접 넣어 만들고, 다음부터 검색 맨 위에 나온다', async () => {
  await addMeal('2026-11-28', 640)
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '음식 추가' }))
  await userEvent.click(await screen.findByRole('button', { name: '직접 만들기' }))
  const dialog = await screen.findByRole('dialog', { name: '내 음식 만들기' })
  await userEvent.type(within(dialog).getByLabelText('이름'), '엄마 닭가슴살 볶음')
  await userEvent.type(within(dialog).getByLabelText('기준량 (g)'), '200')
  await userEvent.type(within(dialog).getByLabelText('칼로리 (kcal)'), '300')
  await userEvent.type(within(dialog).getByLabelText('탄수화물 (g)'), '10')
  await userEvent.type(within(dialog).getByLabelText('단백질 (g)'), '40')
  await userEvent.type(within(dialog).getByLabelText('지방 (g)'), '8')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  // 만든 뒤 바로 양을 정하는 창이 뜨고, 기본값은 기준량 1인분이다
  const amount = await screen.findByRole('dialog', { name: '엄마 닭가슴살 볶음' })
  expect(within(amount).getByLabelText('단위')).toHaveValue('200')
  await userEvent.click(within(amount).getByRole('button', { name: '추가' }))
  await waitFor(async () => expect((await mealsOn('2026-11-28'))[0].items[0]).toMatchObject({ amount: 200, per100: { kcal: 150, prot: 20 } }))
  expect((await db.myFoods.toArray()).map(f => f.name)).toEqual(['엄마 닭가슴살 볶음'])
})

test('끼니를 내 음식으로 저장하면 재료 합계를 인분으로 나눈 음식이 생긴다', async () => {
  const m = await addMeal('2026-11-28', 640)
  await addMealItem(m.id, chicken)
  await addMealItem(m.id, { ...chicken, foodId: 'P1', name: '바나나우유', unit: 'ml', amount: 250, per100: { kcal: 66, carb: 11, prot: 2.5, fat: 1.4, sugar: 10, sodium: 50 } })
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '끼니 고치기' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '내 음식으로 저장' }))
  const dialog = await screen.findByRole('dialog', { name: '내 음식으로 저장' })
  await userEvent.type(within(dialog).getByLabelText('이름'), '운동 후 세트')
  await userEvent.clear(within(dialog).getByLabelText('몇 인분'))
  await userEvent.type(within(dialog).getByLabelText('몇 인분'), '2')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect(await db.myFoods.count()).toBe(1))
  const mine = (await db.myFoods.toArray())[0]
  // 400g에 324kcal → 100g당 81kcal, 1인분 200g
  expect(mine).toMatchObject({ name: '운동 후 세트', serving: 200, kcal: 81, ingredients: [{ foodId: 'R1' }, { foodId: 'P1' }] })
})

test('당류·나트륨을 모르는 재료가 있으면 내 음식의 당류·나트륨은 비워 둔다', async () => {
  const m = await addMeal('2026-11-28', 640)
  await addMealItem(m.id, chicken)
  await addMealItem(m.id, { ...chicken, foodId: 'P1', name: '바나나우유', unit: 'ml', amount: 250, per100: { kcal: 66, carb: 11, prot: 2.5, fat: 1.4, sugar: 10, sodium: 50 } })
  renderAt(<DietPage />, '/diet')
  await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '끼니 고치기' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '내 음식으로 저장' }))
  const dialog = await screen.findByRole('dialog', { name: '내 음식으로 저장' })
  await userEvent.type(within(dialog).getByLabelText('이름'), '세트')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect(await db.myFoods.count()).toBe(1))
  expect((await db.myFoods.toArray())[0]).toMatchObject({ sugar: null, sodium: 75 * 100 / 400 + 125 * 100 / 400 })
})

test('끼니 추가를 빠르게 두 번 눌러도 끼니는 하나만 생긴다', async () => {
  renderAt(<DietPage />, '/diet')
  const add = await screen.findByRole('button', { name: '끼니 추가' })
  await Promise.all([userEvent.click(add), userEvent.click(add)])
  await screen.findByRole('region', { name: '1끼 · 10:40' })
  expect(await mealsOn('2026-11-28')).toHaveLength(1)
})

describe('찾기·고르기 업그레이드', () => {
  const openSheet = async (name = '1끼 · 10:40') => {
    await userEvent.click(within(await screen.findByRole('region', { name })).getByRole('button', { name: '음식 추가' }))
  }

  test('초성으로 찾고, 저칼로리 순으로 다시 줄 세운다', async () => {
    await addMeal('2026-11-28', 640)
    renderAt(<DietPage />, '/diet')
    await openSheet()
    const search = await screen.findByRole('searchbox', { name: '음식 검색' })
    await userEvent.type(search, 'ㄷㄱ ㄱㅅ')
    expect(await screen.findByRole('button', { name: /^닭고기 가슴살 생것 고단백.*단백질 23g/ })).toBeInTheDocument()
    await userEvent.clear(search)
    await userEvent.type(search, '고기')
    const names = () => screen.getAllByRole('button', { name: /kcal \// }).map(b => b.textContent ?? '')
    await waitFor(() => expect(names()).toHaveLength(2))
    expect(names()[0]).toMatch(/^닭고기/)
    await userEvent.click(screen.getByRole('radio', { name: '저칼로리 순' }))
    await waitFor(() => expect(names()[0]).toMatch(/^김치찌개/))
  })

  test('남은 목표를 보여 주고, 단백질을 채울 음식을 양과 함께 추천한다', async () => {
    await saveDietTarget({ profile: null, manual: { kcal: 2000, prot: 100, carb: null, fat: null } })
    const m = await addMeal('2026-11-28', 640)
    await addMealItem(m.id, chicken)
    renderAt(<DietPage />, '/diet')
    await openSheet()
    const box = await screen.findByRole('region', { name: '남은 목표 채우기' })
    expect(await within(box).findByText('남은 목표 1,841kcal · 단백질 66g')).toBeInTheDocument()
    await userEvent.click(await within(box).findByRole('button', { name: /^닭고기 가슴살 생것150g · 단백질 35g/ }))
    expect(within(await screen.findByRole('dialog', { name: '닭고기 가슴살 생것' })).getByLabelText('양')).toHaveValue('150')
  })

  test('끼니를 세트로 저장하고 다른 끼니에 한 번에 넣는다', async () => {
    const m = await addMeal('2026-11-28', 640)
    await addMealItem(m.id, chicken)
    await addMealItem(m.id, { ...chicken, foodId: 'P1', name: '바나나우유', unit: 'ml', amount: 240 })
    await addMeal('2026-11-28', 900)
    renderAt(<DietPage />, '/diet')
    await userEvent.click(within(await screen.findByRole('region', { name: '1끼 · 10:40' })).getByRole('button', { name: '끼니 고치기' }))
    await userEvent.click(await screen.findByRole('button', { name: '끼니 세트로 저장' }))
    await userEvent.type(screen.getByLabelText('세트 이름'), '출근 아침')
    await userEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(async () => expect((await getDietPrefs()).mealSets.map(s => s.name)).toEqual(['출근 아침']))

    await openSheet('2끼 · 15:00')
    const sets = await screen.findByRole('region', { name: '끼니 세트' })
    await userEvent.click(await within(sets).findByRole('button', { name: /^출근 아침.*kcal/ }))
    await waitFor(async () => expect((await mealsOn('2026-11-28'))[1].items.map(i => [i.name, i.amount])).toEqual([['닭고기_가슴살_생것', 150], ['바나나우유', 240]]))
  })

  test('먹은 기록과 몸무게 추세로 목표 칼로리를 다시 맞춘다', async () => {
    await saveDietTarget({ profile: { sex: 'male', age: 35, height: 175, weight: 80, activity: 2, goal: 'lose' }, manual: { kcal: null, carb: null, prot: null, fat: null } })
    const day = (i: number) => {
      const d = new Date(2026, 10, 28 - i)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    // 어제까지 28일 동안 하루 2,000kcal, 몸무게는 4주에 1kg 빠짐
    await db.meals.bulkAdd(Array.from({ length: 28 }, (_, i) => ({ id: `m${i}`, date: day(i + 1), at: 600, name: '', items: [{ ...chicken, amount: 2000, per100: { ...chicken.per100, kcal: 100 } }] })))
    await db.bodyEntries.bulkAdd([28, 21, 14, 7, 0].map(i => ({ id: `w${i}`, metricId: 'weight', date: day(i), value: 80 - (28 - i) / 28 })))
    renderAt(<DietPage />, '/diet')
    // 계산값(약 2,600kcal대)과 400kcal 넘게 차이 나서 알려 준다
    await userEvent.click(await screen.findByRole('button', { name: /최근 기록으로 보면 목표 칼로리는 1,850kcal/ }))
    const dialog = await screen.findByRole('dialog', { name: '목표 칼로리 다시 맞추기' })
    expect(within(dialog).getByText('실제 유지 칼로리 약 2,280kcal')).toBeInTheDocument()
    expect(within(dialog).getByText(/주당 -0.25kg \(-0.3%\) · 감량 알맞은 범위 -1% ~ -0.5%보다 느림/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '목표 칼로리를 1,850kcal로' }))
    expect(await within(dialog).findByRole('status')).toHaveTextContent('1,850kcal로 바꿨습니다')
  })
})
