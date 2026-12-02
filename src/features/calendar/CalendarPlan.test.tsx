import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addMeal, addMealItem } from '@/db/diet'
import { db } from '@/db/db'
import { getPlan, updatePlan } from '@/db/repo'
import type { SessionItem } from '@/domain/types'
import { BENCH, renderAt, resetDb, seedFinished, SQUAT } from '@/test/fixtures'
import { CalendarPage } from './CalendarPage'

const item = (exerciseId: string): SessionItem => ({ exerciseId, sets: [{ weight: 60, reps: 8, sec: null, km: null, done: false }], memo: '' })
const plan = (date: string, ...ids: string[]) => updatePlan(date, p => ({ ...p, items: ids.map(item) }))
const day = (name: string) => screen.findByRole('button', { name })

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
  await seedFinished('2026-11-27', [[SQUAT, [[80, 8], [80, 8]]]], 52)
})
afterEach(() => vi.useRealTimers())

test('내일 날짜를 한 번 더 누르면 운동 계획과 식단 계획만 고른다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 29일'))
  await userEvent.click(await day('11월 29일'))
  const dialog = await screen.findByRole('dialog', { name: '11월 29일 계획' })
  expect(within(dialog).getByRole('link', { name: '운동 계획' })).toHaveAttribute('href', '/workout?plan=2026-11-29')
  expect(within(dialog).getByRole('link', { name: '식단 계획' })).toHaveAttribute('href', '/diet?date=2026-11-29')
  expect(within(dialog).queryByRole('link', { name: '신체 기록' })).not.toBeInTheDocument()
})

test('지난 날의 추가 창에도 운동 계획이 있다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 28일'))
  const dialog = await screen.findByRole('dialog', { name: '11월 28일 기록 추가' })
  expect(within(dialog).getByRole('link', { name: '운동 계획' })).toHaveAttribute('href', '/workout?plan=2026-11-28')
})

test('계획이 있는 날에는 속이 빈 점이 찍히고 운동 점은 없다', async () => {
  await plan('2026-11-30', BENCH)
  const m = await addMeal('2026-11-29', 600)
  await addMealItem(m.id, { foodId: 'R1', name: '닭', unit: 'g', amount: 100, per100: { kcal: 100, carb: 0, prot: 20, fat: 1, sugar: null, sodium: null }, planned: true })
  renderAt(<CalendarPage />)
  const d30 = await day('11월 30일')
  await waitFor(() => expect(d30.querySelectorAll('[data-plan]')).toHaveLength(1))
  expect(d30.querySelectorAll('[data-part]')).toHaveLength(0)
  expect((await day('11월 29일')).querySelectorAll('[data-plan]')).toHaveLength(1)
  expect((await day('11월 27일')).querySelectorAll('[data-plan]')).toHaveLength(0)
})

test('미래 날짜 요약에 운동 계획과 식단 계획이 보이고 누르면 계획 화면으로 간다', async () => {
  await plan('2026-11-30', BENCH, SQUAT)
  const m = await addMeal('2026-11-30', 600)
  await addMealItem(m.id, { foodId: 'R1', name: '닭', unit: 'g', amount: 300, per100: { kcal: 100, carb: 0, prot: 20, fat: 1, sugar: null, sodium: null }, planned: true })
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 30일'))
  expect(await screen.findByRole('link', { name: '운동 계획: 벤치프레스 외 1개' })).toHaveAttribute('href', '/workout?plan=2026-11-30')
  expect(screen.getByRole('link', { name: '식단 계획: 끼니 1 · 300kcal' })).toHaveAttribute('href', '/diet?date=2026-11-30')
})

test('지난 운동을 계획으로 복사한다. 기본은 내일이다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 27일'))
  await userEvent.click(await screen.findByRole('button', { name: '계획으로 복사' }))
  const dialog = await screen.findByRole('dialog', { name: '계획으로 복사' })
  expect(within(dialog).getByLabelText('계획할 날짜')).toHaveValue('2026-11-29')
  await userEvent.click(within(dialog).getByRole('button', { name: '복사' }))
  await waitFor(async () => expect((await getPlan('2026-11-29'))?.items.map(i => i.exerciseId)).toEqual([SQUAT]))
  expect((await getPlan('2026-11-29'))!.items[0].sets.every(s => !s.done)).toBe(true)
})

test('이미 계획이 있는 날로 복사하면 묻고, 뒤에 더하기는 합친다', async () => {
  await plan('2026-11-29', BENCH)
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 27일'))
  await userEvent.click(await screen.findByRole('button', { name: '계획으로 복사' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: '계획으로 복사' })).getByRole('button', { name: '복사' }))
  const ask = await screen.findByRole('dialog', { name: '이 날에 이미 계획이 있습니다' })
  expect(within(ask).getByRole('button', { name: '바꾸기' })).toBeInTheDocument()
  await userEvent.click(within(ask).getByRole('button', { name: '뒤에 더하기' }))
  await waitFor(async () => expect((await getPlan('2026-11-29'))?.items.map(i => i.exerciseId)).toEqual([BENCH, SQUAT]))
})

test('지난 날의 남은 계획은 그날 기록으로 옮길 수 있다', async () => {
  await plan('2026-11-26', BENCH)
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 26일'))
  expect(await screen.findByRole('link', { name: '운동 계획: 벤치프레스' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '이 날 기록으로 옮기기' }))
  await waitFor(async () => expect((await db.sessions.where('date').equals('2026-11-26').toArray()).flatMap(s => s.items.map(i => i.exerciseId))).toEqual([BENCH]))
  expect(screen.getByTestId('location')).toHaveTextContent(/\/workout\?edit=/)
})

test('지난 날 계획을 다 했으면 계획 점이 사라진다', async () => {
  await plan('2026-11-27', SQUAT)
  await plan('2026-11-26', BENCH)
  renderAt(<CalendarPage />)
  const d26 = await day('11월 26일')
  await waitFor(() => expect(d26.querySelectorAll('[data-plan]')).toHaveLength(1))
  expect((await day('11월 27일')).querySelectorAll('[data-plan]')).toHaveLength(0)
})

test('옮기기만 하고 아무 세트도 체크하지 않은 기록은 계획을 가리지 않는다', async () => {
  const { createSessionOn, loadPlanItems, planItemsLeft } = await import('@/db/repo')
  await plan('2026-11-26', BENCH)
  const s = await createSessionOn('2026-11-26')
  await loadPlanItems(s.id, [item(BENCH)])
  expect((await planItemsLeft('2026-11-26')).map(i => i.exerciseId)).toEqual([BENCH])
})

test('계획으로 복사는 지난 날짜를 고를 수 없다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await day('11월 27일'))
  await userEvent.click(await screen.findByRole('button', { name: '계획으로 복사' }))
  const dialog = await screen.findByRole('dialog', { name: '계획으로 복사' })
  const input = within(dialog).getByLabelText('계획할 날짜')
  expect(input).toHaveAttribute('min', '2026-11-28')
  await userEvent.clear(input)
  await userEvent.type(input, '2026-11-20')
  expect(within(dialog).getByRole('button', { name: '복사' })).toBeDisabled()
})
