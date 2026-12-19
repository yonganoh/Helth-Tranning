import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addPlanItem, getActiveSession, updatePlan } from '@/db/repo'
import { BENCH, renderAt, resetDb, SQUAT } from '@/test/fixtures'
import { WorkoutPage } from './WorkoutPage'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const NOW = new Date(2026, 11, 2, 18, 0).getTime()
const TODAY = '2026-12-02'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

async function planToday() {
  await addPlanItem(TODAY, BENCH)
  await addPlanItem(TODAY, SQUAT)
  await updatePlan(TODAY, p => ({ ...p, items: p.items.map((it, i) => (i === 0 ? { ...it, main: true, method: 'top_backoff' as const, sets: it.sets.map(s => ({ ...s, weight: 80, reps: 6 })) } : it)) }))
}

async function load() {
  const box = await screen.findByRole('region', { name: '오늘 계획' })
  expect(within(box).getByText('벤치프레스 · 스쿼트')).toBeInTheDocument()
  await userEvent.click(within(box).getByRole('button', { name: '오늘 계획 불러오기' }))
  // 첫 종목 부위의 준비 스트레칭이 먼저 한 번 뜬다
  await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
  return screen.findByRole('region', { name: '벤치프레스' })
}

test('오늘 계획이 있으면 불러와서 계획한 세트를 미완료로 깐다', async () => {
  await planToday()
  renderAt(<WorkoutPage />, '/workout')
  const bench = await load()
  expect(within(bench).getByLabelText('1세트 무게')).toHaveValue('80')
  const s = (await getActiveSession())!
  expect(s.items.map(it => it.exerciseId)).toEqual([BENCH, SQUAT])
  expect(s.items[0].sets.every(x => !x.done && x.weight === 80 && x.reps === 6)).toBe(true)
  expect(s.items[0].main).toBe(true)
})

test('불러온 뒤 계획을 고쳐도 시작한 운동은 그대로다', async () => {
  await planToday()
  renderAt(<WorkoutPage />, '/workout')
  await load()
  await updatePlan(TODAY, p => ({ ...p, items: p.items.map(it => ({ ...it, sets: it.sets.map(x => ({ ...x, weight: 200 })) })) }))
  expect((await getActiveSession())!.items[0].sets[0].weight).toBe(80)
})

test('불러온 종목을 지우면 「계획에서 종목 더하기」로 다시 더할 수 있다', async () => {
  await planToday()
  renderAt(<WorkoutPage />, '/workout')
  await load()
  expect(screen.queryByRole('button', { name: '계획에서 종목 더하기' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '스쿼트 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '종목 삭제' }))
  await userEvent.click(await screen.findByRole('button', { name: '계획에서 종목 더하기' }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.click(within(dialog).getByRole('button', { name: '스쿼트' }))
  await userEvent.click(within(dialog).getByRole('button', { name: '더하기' }))
  await waitFor(async () => expect((await getActiveSession())!.items.map(it => it.exerciseId)).toEqual([BENCH, SQUAT]))
})

test('완료 세트 없이 끝내 버려지면 다시 열었을 때 불러오기가 또 뜬다', async () => {
  await planToday()
  const view = renderAt(<WorkoutPage />, '/workout')
  await load()
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  await screen.findByText('완료한 세트가 없어 저장하지 않았습니다.')
  view.unmount()
  renderAt(<WorkoutPage />, '/workout')
  expect(await screen.findByRole('region', { name: '오늘 계획' })).toBeInTheDocument()
})

test('계획이 없는 날은 불러오기가 없다', async () => {
  await addPlanItem('2026-12-03', BENCH)
  renderAt(<WorkoutPage />, '/workout')
  await screen.findByRole('button', { name: /^가슴/ })
  expect(screen.queryByRole('region', { name: '오늘 계획' })).not.toBeInTheDocument()
})
