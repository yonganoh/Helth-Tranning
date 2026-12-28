import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addItem, getActiveSession, setMainItem, startSession } from '@/db/repo'
import type { SetEntry } from '@/domain/types'
import { BENCH, resetDb, SQUAT } from '@/test/fixtures'
import { WorkoutHarness } from './testHarness'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const START = new Date(2026, 10, 28, 9, 0).getTime()

const Harness = WorkoutHarness

const s = (weight: number, reps: number, kind?: SetEntry['kind']): SetEntry => ({ weight, reps, sec: null, km: null, done: true, ...(kind ? { kind } : {}) })

/** 끝낸 지난 운동을 넣는다. 탑세트가 있으면 실제로 저장되는 것처럼 탑세트 + 백오프로 한 메인 종목으로 넣는다 */
async function past(date: string, exerciseId: string, sets: SetEntry[]) {
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(y, m - 1, d, 10).getTime()
  await db.sessions.add({ id: crypto.randomUUID(), date, startedAt: at, endedAt: at + 1000, memo: '', stretchPre: [], stretchPost: [], items: [{ exerciseId, sets, memo: '', ...(sets.some(x => x.kind === 'top') ? { main: true, method: 'top_backoff' as const } : {}) }] })
}

/** 오늘 운동을 열고 종목을 넣는다. 첫 종목을 메인으로 지정해 둔다 (사용자가 ⋮에서 지정한 것과 같다) */
async function open(...exerciseIds: string[]) {
  const session = await startSession(START)
  for (const id of exerciseIds) await addItem(session.id, id)
  if (!(await getActiveSession())!.items.some(it => it.main)) await setMainItem(session.id, 0)
}

const sets = async (index = 0) => (await getActiveSession())!.items[index].sets
const shape = (list: SetEntry[]) => list.map(x => [x.kind ?? 'normal', x.weight, x.reps])

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

test('메인 종목에는 운동법과 추천 무게가 이유와 함께 나온다', async () => {
  await past('2026-11-21', BENCH, [s(40, 8, 'warmup'), s(80, 8, 'top'), s(72.5, 9, 'backoff')])
  await open(BENCH)
  render(<Harness />)
  expect(await screen.findByText('메인')).toBeInTheDocument()
  expect(await screen.findByLabelText('운동법')).toHaveValue('top_backoff')
  const box = await screen.findByRole('region', { name: '추천' })
  expect(within(box).getByText('추천 탑세트 82.5kg')).toBeInTheDocument()
  expect(within(box).getByText('지난번 탑세트 80kg × 8회로 목표(8회)를 채워서 2.5kg 올립니다.')).toBeInTheDocument()
})

test('추천대로 채우면 워밍업·탑·백오프 세트가 깔린다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  await waitFor(async () =>
    expect(shape(await sets())).toEqual([
      ['warmup', 42.5, 8], ['warmup', 57.5, 5], ['top', 82.5, 8], ['backoff', 75, 8], ['backoff', 75, 8],
    ]))
  await waitFor(() => expect(screen.getAllByRole('button', { name: /종류: 워밍업$/ })).toHaveLength(2))
  expect(screen.getAllByRole('button', { name: /종류: 백오프$/ })).toHaveLength(2)
  expect(screen.getByRole('button', { name: '1세트 종류: 탑세트' })).toHaveTextContent('탑')
})

test('탑세트를 실제로 4회만 했으면 백오프 무게를 그에 맞게 낮춘다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  // 워밍업 두 줄이 깔린 뒤의 1세트(탑세트)를 고친다
  await waitFor(() => expect(screen.getAllByRole('button', { name: /종류: 워밍업$/ })).toHaveLength(2))
  const reps = await screen.findByLabelText('1세트 횟수')
  await userEvent.clear(reps)
  await userEvent.type(reps, '4')
  await userEvent.tab()
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'backoff').map(x => x.weight)).toEqual([67.5, 67.5]))
})

test('운동법을 5×5로 바꾸면 세트가 다시 깔리고 그 종목에 기억된다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.selectOptions(await screen.findByLabelText('운동법'), 'five_by_five')
  // 탑세트 기록 80kg × 8회에서 환산: 추정 최대 101.3kg → 5×5에 쓸 무게
  await waitFor(async () => expect(shape(await sets())).toEqual([1, 2, 3, 4, 5].map(() => ['normal', 82.5, 5])))
  expect((await db.exercises.get(BENCH))?.method).toBe('five_by_five')
  expect((await getActiveSession())!.items[0].method).toBe('five_by_five')
})

test('이미 완료한 세트가 있으면 세트를 다시 깔지 않는다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top'), s(72.5, 9, 'backoff')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: '추천대로 채우기' })).not.toBeInTheDocument())
  await userEvent.selectOptions(screen.getByLabelText('운동법'), 'five_by_five')
  await waitFor(async () => expect((await getActiveSession())!.items[0].method).toBe('five_by_five'))
  expect(await sets()).toHaveLength(2)
})

test('드랍세트로 이어지는 세트 사이에는 휴식 타이머가 뜨지 않는다', async () => {
  await past('2026-11-21', BENCH, [s(60, 10)])
  await open(BENCH)
  render(<Harness />)
  await userEvent.selectOptions(await screen.findByLabelText('운동법'), 'drop')
  await waitFor(async () => expect((await sets()).map(x => x.kind ?? 'normal')).toEqual(['normal', 'normal', 'drop', 'drop']))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByText('휴식 중')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '건너뛰기' }))
  await userEvent.click(screen.getByRole('button', { name: '2세트 완료' }))
  await waitFor(async () => expect((await sets())[1].done).toBe(true))
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
})

test('처음 하는 메인 종목은 추천 대신 안내가 나오고, 넣은 무게로 세트를 짤 수 있다', async () => {
  await open(BENCH)
  render(<Harness />)
  expect(await screen.findByText('처음 하는 종목이라 추천할 기록이 없습니다. 탑세트 무게를 넣어 주세요.')).toBeInTheDocument()
  const weight = screen.getByLabelText('1세트 무게')
  await userEvent.clear(weight)
  await userEvent.type(weight, '60')
  await userEvent.tab()
  await waitFor(async () => expect((await sets())[0].weight).toBe(60))
  await userEvent.click(screen.getByRole('button', { name: '이 무게로 세트 짜기' }))
  await waitFor(async () => expect(shape(await sets())[2]).toEqual(['top', 60, 8]))
})

test('메인이 아닌 종목에는 추천이 없고, 메인으로 지정할 수 있다', async () => {
  await past('2026-11-21', SQUAT, [s(100, 8, 'top')])
  await open(BENCH, SQUAT)
  // 오늘은 벤치를 메인으로 해 두었다
  await setMainItem((await getActiveSession())!.id, 0)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '스쿼트 펼치기' }))
  expect(screen.queryByRole('region', { name: '추천' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '스쿼트 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '메인으로 지정' }))
  expect(await screen.findByText('추천 탑세트 102.5kg')).toBeInTheDocument()
  expect((await getActiveSession())!.items.map(i => Boolean(i.main))).toEqual([false, true])
})

test('운동법 설정에서 탑세트 목표를 바꾸면 그 종목에 저장되고 추천이 달라진다', async () => {
  await past('2026-11-21', BENCH, [s(80, 6, 'top')])
  await open(BENCH)
  render(<Harness />)
  expect(await screen.findByText('추천 탑세트 80kg')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '운동법 설정' }))
  const dialog = await screen.findByRole('dialog')
  const max = within(dialog).getByLabelText('탑세트 최대 횟수')
  await userEvent.clear(max)
  await userEvent.type(max, '6')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await screen.findByText('추천 탑세트 82.5kg')).toBeInTheDocument()
  expect((await db.exercises.get(BENCH))?.methodConfig).toMatchObject({ topMax: 6 })
})

test('맨몸 메인 종목은 지난번보다 한 번 더를 제안한다', async () => {
  await past('2026-11-21', 'Pullups', [{ weight: null, reps: 8, sec: null, km: null, done: true }, { weight: null, reps: 6, sec: null, km: null, done: true }])
  await open('Pullups')
  render(<Harness />)
  expect(await screen.findByText('지난번 최고 8회. 오늘은 9회를 노려 보세요.')).toBeInTheDocument()
  expect(screen.queryByLabelText('운동법')).not.toBeInTheDocument()
})

test('손으로 고친 백오프 무게는 탑세트를 체크해도 바뀌지 않는다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  const back = await screen.findByLabelText('2세트 무게')
  await userEvent.clear(back)
  await userEvent.type(back, '70')
  await userEvent.tab()
  await waitFor(async () => expect((await sets())[3].weight).toBe(70))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await sets())[2].done).toBe(true))
  expect((await sets()).filter(x => x.kind === 'backoff').map(x => x.weight)).toEqual([70, 75])
})

test('탑세트를 체크한 뒤 횟수를 고쳐도 백오프 무게가 다시 맞춰진다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  await waitFor(() => expect(screen.getAllByRole('button', { name: /종류: 워밍업$/ })).toHaveLength(2))
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await sets())[2].done).toBe(true))
  const reps = screen.getByLabelText('1세트 횟수')
  await userEvent.clear(reps)
  await userEvent.type(reps, '4')
  await userEvent.tab()
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'backoff').map(x => x.weight)).toEqual([67.5, 67.5]))
})

test('레스트-포즈 설정에서 첫 세트 횟수를 6으로 낮춰 저장할 수 있다', async () => {
  await past('2026-11-21', BENCH, [s(60, 10)])
  await open(BENCH)
  render(<Harness />)
  await userEvent.selectOptions(await screen.findByLabelText('운동법'), 'rest_pause')
  await userEvent.click(screen.getByRole('button', { name: '운동법 설정' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByRole('switch', { name: '워밍업 세트 넣기' })).not.toBeInTheDocument()
  const first = within(dialog).getByLabelText('첫 세트 횟수')
  await userEvent.clear(first)
  await userEvent.type(first, '6')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await db.exercises.get(BENCH))?.methodConfig).toMatchObject({ repMax: 6 }))
})

test('탑세트 줄에서 세트 추가를 누르면 탑세트가 하나 더 생기지 않는다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.selectOptions(await screen.findByLabelText('운동법'), 'five_by_five')
  await userEvent.selectOptions(screen.getByLabelText('운동법'), 'top_backoff')
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'top')).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: '마지막 세트 삭제' }))
  await userEvent.click(screen.getByRole('button', { name: '마지막 세트 삭제' }))
  await waitFor(async () => expect((await sets()).at(-1)?.kind).toBe('top'))
  await userEvent.click(screen.getByRole('button', { name: '세트 추가' }))
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'top')).toHaveLength(1))
})

test('메인 해제를 누르면 메인 표시와 추천이 사라진다', async () => {
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '메인 해제' }))
  await waitFor(async () => expect((await getActiveSession())!.items[0].main).toBeFalsy())
  await waitFor(() => expect(screen.queryByText('메인')).not.toBeInTheDocument())
})

test('운동법 설정을 저장하면 화면의 세트가 바로 그 값으로 다시 짜인다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '운동법 설정' }))
  const n = await screen.findByLabelText('백오프 세트 수')
  await userEvent.clear(n)
  await userEvent.type(n, '3')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'backoff')).toHaveLength(3))
  expect((await sets()).find(x => x.kind === 'top')).toMatchObject({ weight: 82.5, reps: 8 })
})

test('이미 한 세트가 있으면 운동법 설정을 저장해도 오늘 세트는 그대로다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  await db.sessions.toCollection().modify(x => { if (x.endedAt === null) x.items[0].sets = [s(80, 8, 'top'), { ...s(70, 8), done: false }] })
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '운동법 설정' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장' }))
  await waitFor(() => expect(screen.queryByLabelText('백오프 세트 수')).toBeNull())
  expect(shape(await sets())).toEqual([['top', 80, 8], ['normal', 70, 8]])
})

test('탑세트를 하기 전에 무게를 고쳐도 백오프 무게가 따라온다', async () => {
  await past('2026-11-21', BENCH, [s(80, 8, 'top')])
  await open(BENCH)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  await waitFor(() => expect(screen.getAllByRole('button', { name: /종류: 백오프$/ })).toHaveLength(2))
  const w = await screen.findByLabelText('1세트 무게')
  await userEvent.clear(w)
  await userEvent.type(w, '100')
  await userEvent.tab()
  await waitFor(async () => expect((await sets()).filter(x => x.kind === 'backoff').map(x => x.weight)).toEqual([90, 90]))
})

test('메인이 아닌 종목 카드에서 탑세트 자동 무게를 바로 켤 수 있고, 켜면 횟수 범위 버튼은 사라진다', async () => {
  await open(BENCH)
  await setMainItem((await getActiveSession())!.id, null)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: /탑세트 자동 무게/ }))
  expect(await screen.findByLabelText('운동법')).toHaveValue('top_backoff')
  expect(screen.queryByRole('button', { name: /횟수 범위/ })).toBeNull()
})

test('추천대로 채우면 쉬는 시간도 세트마다 들어가고, 한 결과에 따라 도는 타이머까지 바뀐다', async () => {
  await past('2026-11-21', SQUAT, [s(100, 8, 'top')])
  await open(SQUAT)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '추천대로 채우기' }))
  await waitFor(() => expect(screen.getByLabelText('1세트 휴식')).toHaveValue('4:00'))
  expect(screen.getByLabelText('2세트 휴식')).toHaveValue('3:00')
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByRole('timer')).toHaveTextContent('4:00')
  const session = (await getActiveSession())!
  const at = session.items[0].sets.findIndex(x => x.kind === 'top')
  await db.sessions.toCollection().modify(x => { if (x.id === session.id) x.items[0].sets[at].rir = 0 })
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('5:00'))
})
