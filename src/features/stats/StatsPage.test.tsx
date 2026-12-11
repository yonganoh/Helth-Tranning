import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BENCH, renderAt, resetDb, seedFinished, SQUAT } from '@/test/fixtures'
import { db } from '@/db/db'
import { addMeal, addMealItem } from '@/db/diet'
import { StatsPage } from './StatsPage'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
})
afterEach(() => vi.useRealTimers())

async function seed() {
  await seedFinished('2026-11-03', [[BENCH, [[55, 10]]]])
  await seedFinished('2026-11-10', [[BENCH, [[60, 10], [62.5, 6]]]])
  await seedFinished('2026-11-24', [[BENCH, [[65, 5]]], [SQUAT, [[80, 8], [80, 8]]]])
}

test('기록이 없으면 안내를 보여 준다', async () => {
  renderAt(<StatsPage />, '/stats')
  expect(await screen.findByText('아직 끝낸 운동이 없습니다. 운동을 기록하면 여기에 통계가 나옵니다.')).toBeInTheDocument()
})

test('부위별 운동 횟수를 날 수와 세트 수로 보여 준다', async () => {
  await seed()
  renderAt(<StatsPage />, '/stats')
  const region = await screen.findByRole('region', { name: '부위별 운동 횟수' })
  const rows = await within(region).findAllByRole('listitem')
  expect(rows.map(r => r.textContent)).toEqual(['가슴3일 · 4세트', '하체1일 · 2세트'])
})

test('기간을 주로 바꾸면 최근 7일만 센다', async () => {
  await seed()
  renderAt(<StatsPage />, '/stats')
  await userEvent.click(within(await screen.findByRole('radiogroup', { name: '기간' })).getByRole('radio', { name: '주' }))
  const region = screen.getByRole('region', { name: '부위별 운동 횟수' })
  await waitFor(() => expect(within(region).getAllByRole('listitem').map(r => r.textContent)).toEqual(['하체1일 · 2세트', '가슴1일 · 1세트']))
})

test('종목 추세는 가장 최근에 한 종목부터 보여 주고, 표에서 날짜별 값과 최고 기록을 볼 수 있다', async () => {
  await seed()
  renderAt(<StatsPage />, '/stats')
  const region = await screen.findByRole('region', { name: '종목 추세' })
  const select = await within(region).findByLabelText('종목')
  await userEvent.selectOptions(select, BENCH)
  // 기본은 추정 1RM: 11월 10일 60kg × 10회 ≈ 80kg 이 가장 크다
  expect(await within(region).findByText('추정 1RM 80kg')).toBeInTheDocument()
  expect(within(region).getAllByRole('row').map(r => r.textContent)).toEqual(['날짜추정 1RM', '11월 24일74.5kg', '11월 10일80kg ★', '11월 3일73.3kg'])
  await userEvent.click(within(region).getByRole('radio', { name: '최고 무게' }))
  expect(await within(region).findByText('최고 무게 65kg')).toBeInTheDocument()
  const rows = within(region).getAllByRole('row').map(r => r.textContent)
  expect(rows).toEqual(['날짜최고 무게', '11월 24일65kg ★', '11월 10일62.5kg ★', '11월 3일55kg'])
})

test('주소에 종목이 있으면 그 종목 추세를 연다', async () => {
  await seed()
  renderAt(<StatsPage />, `/stats?ex=${SQUAT}`)
  const region = await screen.findByRole('region', { name: '종목 추세' })
  await waitFor(() => expect(within(region).getByLabelText('종목')).toHaveValue(SQUAT))
  expect(within(region).getByText('추정 1RM 100.3kg')).toBeInTheDocument()
})

test('유산소를 한 기간에는 합계를 보여 준다', async () => {
  const s = await seedFinished('2026-11-27', [['cardio-treadmill', [[null, 0]]]])
  await db.sessions.update(s.id, { items: [{ exerciseId: 'cardio-treadmill', memo: '', sets: [{ weight: null, reps: null, sec: 1800, km: 5, done: true }] }] })
  renderAt(<StatsPage />, '/stats')
  expect(await screen.findByText('유산소 합계 5km · 30:00 (1일)')).toBeInTheDocument()
})

test('스텝밀을 층으로 적으면 합계에서 km와 따로 보여 준다', async () => {
  await db.exercises.update('cardio-stepmill', { distanceUnit: '층' })
  const s = await seedFinished('2026-11-27', [['cardio-treadmill', [[null, 0]]]])
  const set = (sec: number, km: number) => ({ weight: null, reps: null, sec, km, done: true })
  await db.sessions.update(s.id, {
    items: [
      { exerciseId: 'cardio-treadmill', memo: '', sets: [set(1800, 5)] },
      { exerciseId: 'cardio-stepmill', memo: '', sets: [set(600, 40)] },
    ],
  })
  renderAt(<StatsPage />, '/stats')
  expect(await screen.findByText('유산소 합계 5km · 40층 · 40:00 (1일)')).toBeInTheDocument()
})

test('주소의 종목에 끝낸 기록이 없으면 다른 종목을 보여 주지 않고 알려 준다', async () => {
  await seed()
  renderAt(<StatsPage />, '/stats?ex=Dumbbell_Flyes')
  const region = await screen.findByRole('region', { name: '종목 추세' })
  expect(await within(region).findByText('덤벨 플라이는 아직 끝낸 기록이 없습니다. 아래에서 다른 종목을 고를 수 있습니다.')).toBeInTheDocument()
  expect(within(region).queryByRole('table')).not.toBeInTheDocument()
  await userEvent.selectOptions(within(region).getByLabelText('종목'), SQUAT)
  expect(await within(region).findByText('추정 1RM 100.3kg')).toBeInTheDocument()
})

test('기록이 많으면 최근 12개만 보이고, 더 보기로 전부 볼 수 있다', async () => {
  for (let d = 1; d <= 15; d++) await seedFinished(`2026-11-${String(d).padStart(2, '0')}`, [[BENCH, [[50 + d, 5]]]])
  renderAt(<StatsPage />, '/stats')
  const region = await screen.findByRole('region', { name: '종목 추세' })
  await waitFor(() => expect(within(region).getAllByRole('row')).toHaveLength(13))
  await userEvent.click(within(region).getByRole('button', { name: '이전 기록 3개 더 보기' }))
  expect(within(region).getAllByRole('row')).toHaveLength(16)
})

test('식단을 기록했으면 기록한 날의 하루 평균 칼로리·단백질과 날짜별 표가 나온다', async () => {
  const item = (amount: number) => ({ foodId: 'R1', name: '닭', unit: 'g' as const, amount, per100: { kcal: 100, carb: 10, prot: 20, fat: 2, sugar: null, sodium: null } })
  const a = await addMeal('2026-11-26', 600)
  await addMealItem(a.id, item(1500))
  const b = await addMeal('2026-11-27', 600)
  await addMealItem(b.id, item(2500))
  await addMeal('2026-11-28', 600)
  renderAt(<StatsPage />, '/stats')
  const region = await screen.findByRole('region', { name: '식단' })
  expect(await within(region).findByText('하루 평균 2,000kcal · 단백질 400g (기록한 2일)')).toBeInTheDocument()
  expect(within(region).getAllByRole('row').map(r => r.textContent)).toEqual(['날짜칼로리단백질', '11월 27일2,500kcal500g', '11월 26일1,500kcal300g'])
})

test('식단 통계에는 먹지 않은 계획 음식이 들어가지 않는다', async () => {
  const item = (amount: number, planned?: true) => ({ foodId: 'R1', name: '닭', unit: 'g' as const, amount, per100: { kcal: 100, carb: 10, prot: 20, fat: 2, sugar: null, sodium: null }, ...(planned ? { planned } : {}) })
  const a = await addMeal('2026-11-26', 600)
  await addMealItem(a.id, item(1500))
  await addMealItem(a.id, item(900, true))
  const b = await addMeal('2026-11-27', 600)
  await addMealItem(b.id, item(2500, true))
  renderAt(<StatsPage />, '/stats')
  const region = await screen.findByRole('region', { name: '식단' })
  expect(await within(region).findByText('하루 평균 1,500kcal · 단백질 300g (기록한 1일)')).toBeInTheDocument()
})
