import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addRoutine, addRoutineToPlan, allRoutines, getActiveSession, getPlan } from '@/db/repo'
import { renderAt, resetDb } from '@/test/fixtures'
import { WorkoutPage } from './WorkoutPage'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const NOW = new Date(2026, 11, 2, 21, 0).getTime()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const where = () => screen.getByTestId('location').textContent

async function planBench() {
  await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
  await userEvent.click(await screen.findByRole('button', { name: /^벤치프레스 Barbell Bench Press - Medium/ }))
  return screen.findByRole('region', { name: '벤치프레스' })
}

test('계획 화면에서 종목을 고르면 카드가 생기고 계획에 저장된다. 완료·휴식은 없다', async () => {
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  expect(await screen.findByRole('heading', { name: '12월 3일 (목) 운동 계획' })).toBeInTheDocument()
  const card = await planBench()
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items[0].exerciseId).toBe('Barbell_Bench_Press_-_Medium_Grip'))
  expect(within(card).queryByRole('button', { name: '1세트 완료' })).not.toBeInTheDocument()
  expect(await getActiveSession()).toBeUndefined()

  const weight = within(card).getByLabelText('1세트 무게')
  await userEvent.clear(weight)
  await userEvent.type(weight, '80')
  await userEvent.tab()
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items[0].sets[0].weight).toBe(80))
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
})

test('마지막 종목을 지우면 계획이 사라진다', async () => {
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  await planBench()
  await userEvent.click(screen.getByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '종목 삭제' }))
  await waitFor(async () => expect(await getPlan('2026-12-03')).toBeUndefined())
})

test('계획 지우기는 한 번 묻고 지운 뒤 달력으로 간다', async () => {
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  await planBench()
  await userEvent.click(screen.getByRole('button', { name: '계획 지우기' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '지우기' }))
  await waitFor(() => expect(where()).toBe('/'))
  expect(await getPlan('2026-12-03')).toBeUndefined()
})

test('운동 탭 첫 화면의 「내일 계획 세우기」는 내일 계획 화면으로 간다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('link', { name: '내일 계획 세우기' }))
  await waitFor(() => expect(where()).toBe('/workout?plan=2026-12-03'))
  expect(await screen.findByRole('heading', { name: '12월 3일 (목) 운동 계획' })).toBeInTheDocument()
})

test('그날 운동에 이미 들어간 계획 종목에는 불러옴 표시가 붙는다', async () => {
  const { updatePlan, startSession, loadPlanItems } = await import('@/db/repo')
  const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
  const SQUAT = 'Barbell_Squat'
  const it = (exerciseId: string) => ({ exerciseId, sets: [{ weight: 60, reps: 8, sec: null, km: null, done: false }], memo: '' })
  await updatePlan('2026-12-02', p => ({ ...p, items: [it(BENCH), it(SQUAT)] }))
  const s = await startSession(NOW)
  await loadPlanItems(s.id, [it(BENCH)])
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-02')
  const bench = await screen.findByRole('region', { name: '벤치프레스' })
  expect(within(bench).getByText('불러옴')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '스쿼트' })).queryByText('불러옴')).not.toBeInTheDocument()
})

test('계획 화면에서도 루틴을 골라 한 번에 넣는다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: ['Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Flyes'] })
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
  const routines = await screen.findByRole('region', { name: '루틴' })
  await userEvent.click(within(routines).getByRole('button', { name: /가슴 A/ }))
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items.map(it => it.exerciseId)).toEqual(['Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Flyes']))
  expect(await screen.findByRole('heading', { name: '덤벨 플라이' })).toBeInTheDocument()
})

test('계획 첫 화면에서도 루틴 불러오기로 넣는다', async () => {
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: ['Barbell_Squat'] })
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: '루틴 불러오기' })).getByRole('button', { name: /^하체 A.*종목/ }))
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items.map(it => it.exerciseId)).toEqual(['Barbell_Squat']))
})

test('계획에서 적은 무게·횟수가 루틴에 저장되고, 다른 날 계획에 불러오면 그대로 나온다', async () => {
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  const card = await planBench()
  const weight = within(card).getByLabelText('1세트 무게')
  await userEvent.clear(weight)
  await userEvent.type(weight, '82.5')
  const reps = within(card).getByLabelText('1세트 횟수')
  await userEvent.clear(reps)
  await userEvent.type(reps, '7')
  await userEvent.tab()
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items[0].sets[0]).toMatchObject({ weight: 82.5, reps: 7 }))
  await userEvent.click(screen.getByRole('button', { name: '루틴으로 저장' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴으로 저장' })
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await allRoutines())[0]?.sets?.['Barbell_Bench_Press_-_Medium_Grip']?.[0]).toMatchObject({ weight: 82.5, reps: 7 }))

  await addRoutineToPlan('2026-12-05', (await allRoutines())[0])
  expect((await getPlan('2026-12-05'))?.items[0].sets[0]).toMatchObject({ weight: 82.5, reps: 7, done: false })
})

test('계획 카드에도 메모를 적을 수 있고, 루틴으로 저장하면 메모도 들어간다', async () => {
  renderAt(<WorkoutPage />, '/workout?plan=2026-12-03')
  const card = await planBench()
  await userEvent.type(within(card).getByLabelText('종목 메모'), '어깨 조심')
  await userEvent.click(screen.getByRole('button', { name: '메모 저장' }))
  await waitFor(async () => expect((await getPlan('2026-12-03'))?.items[0].memo).toBe('어깨 조심'))
  await userEvent.click(screen.getByRole('button', { name: '루틴으로 저장' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴으로 저장' })
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await allRoutines())[0]?.memos).toEqual({ 'Barbell_Bench_Press_-_Medium_Grip': '어깨 조심' }))
})
