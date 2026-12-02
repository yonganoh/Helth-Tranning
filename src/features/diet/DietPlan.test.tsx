import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { _pendingFoods, _resetFoodCache, addMeal, addMealItem, mealsOn } from '@/db/diet'
import type { FoodFile } from '@/domain/food'
import { renderAt, resetDb } from '@/test/fixtures'
import { DietPage } from './DietPage'

const file: FoodFile = {
  source: 's', version: 'test',
  foods: [['R1', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null]],
}
vi.mock('@/data/foodVersion', () => ({ FOOD_DATA_VERSION: 'test' }))

const chicken = { foodId: 'R1', name: '닭고기_가슴살_생것', unit: 'g' as const, amount: 100, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } }
const kcalTotal = () => screen.getByText(/kcal$/, { selector: 'section[aria-label="하루 합계"] p.text-2xl' })

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 21, 0))
  await resetDb()
  _resetFoodCache()
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(file))) as typeof fetch
})
afterEach(async () => {
  cleanup()
  await _pendingFoods()
  await new Promise(r => setTimeout(r, 20))
  vi.useRealTimers()
})

test('내일로 넘어가 음식을 넣으면 계획이 되고, 합계에는 계획 포함으로만 보인다', async () => {
  renderAt(<DietPage />, '/diet')
  await userEvent.click(await screen.findByRole('button', { name: '다음 날' }))
  expect(await screen.findByRole('heading', { name: '12월 3일 (목) 계획' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '끼니 추가' }))
  const meal = await screen.findByRole('region', { name: /^1끼/ })
  await userEvent.click(within(meal).getByRole('button', { name: '음식 추가' }))
  await userEvent.type(await screen.findByRole('searchbox', { name: '음식 검색' }), '가슴살')
  await userEvent.click(await screen.findByRole('button', { name: /^닭고기 가슴살 생것.*kcal/ }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: '닭고기 가슴살 생것' })).getByRole('button', { name: '추가' }))
  await waitFor(async () => expect((await mealsOn('2026-12-03'))[0].items[0].planned).toBe(true))
  expect(kcalTotal()).toHaveTextContent('0kcal')
  expect(await screen.findByText('계획 포함 106kcal')).toBeInTheDocument()
})

test('먹음을 누르면 합계에 들어가고, 모두 먹음은 끼니 전체를 체크한다', async () => {
  const m = await addMeal('2026-12-02', 600)
  await addMealItem(m.id, { ...chicken, planned: true })
  await addMealItem(m.id, { ...chicken, amount: 200, planned: true })
  renderAt(<DietPage />, '/diet')
  const meal = await screen.findByRole('region', { name: /^1끼/ })
  await userEvent.click(within(meal).getAllByRole('button', { name: '닭고기 가슴살 생것 먹음' })[0])
  await waitFor(() => expect(kcalTotal()).toHaveTextContent('106kcal'))
  expect(screen.getByText('계획 포함 318kcal')).toBeInTheDocument()
  await userEvent.click(within(meal).getByRole('button', { name: '모두 먹음' }))
  await waitFor(() => expect(kcalTotal()).toHaveTextContent('318kcal'))
  expect(screen.queryByText(/계획 포함/)).not.toBeInTheDocument()
})

test('계획 음식이 있는 지난 끼니를 오늘 다시 먹기로 복사해도 오늘 합계는 먹은 것만 는다', async () => {
  const m = await addMeal('2026-12-01', 600)
  await addMealItem(m.id, chicken)
  await addMealItem(m.id, { ...chicken, amount: 300, planned: true })
  renderAt(<DietPage />, '/diet?date=2026-12-01')
  await userEvent.click(within(await screen.findByRole('region', { name: /^1끼/ })).getByRole('button', { name: '오늘 다시 먹기' }))
  await waitFor(async () => expect(await mealsOn('2026-12-02')).toHaveLength(1))
  const today = (await mealsOn('2026-12-02'))[0].items
  expect(today.map(i => Boolean(i.planned))).toEqual([false, true])
})

test('미래 날짜에서는 먹음 체크를 할 수 없다 (계획이 미리 칼로리로 새지 않게)', async () => {
  const m = await addMeal('2026-12-03', 600)
  await addMealItem(m.id, { ...chicken, planned: true })
  renderAt(<DietPage />, '/diet?date=2026-12-03')
  const meal = await screen.findByRole('region', { name: /^1끼/ })
  expect(await within(meal).findByText('닭고기 가슴살 생것')).toBeInTheDocument()
  expect(within(meal).queryByRole('button', { name: '닭고기 가슴살 생것 먹음' })).not.toBeInTheDocument()
  expect(within(meal).queryByRole('button', { name: '모두 먹음' })).not.toBeInTheDocument()
})

test('미래 날짜 끼니에는 「오늘 다시 먹기」가 없다', async () => {
  const m = await addMeal('2026-12-03', 600)
  await addMealItem(m.id, { ...chicken, planned: true })
  renderAt(<DietPage />, '/diet?date=2026-12-03')
  const meal = await screen.findByRole('region', { name: /^1끼/ })
  expect(await within(meal).findByRole('button', { name: '다른 날로 복사' })).toBeInTheDocument()
  expect(within(meal).queryByRole('button', { name: '오늘 다시 먹기' })).not.toBeInTheDocument()
})
