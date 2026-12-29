import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addItem, getActiveSession, getSettings, startSession, updateSettings } from '@/db/repo'
import * as alarm from '@/lib/alarm'
import { BENCH, resetDb, seedFinished } from '@/test/fixtures'
import { WorkoutHarness } from './testHarness'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const START = new Date(2026, 10, 28, 9, 0).getTime()

const Harness = WorkoutHarness

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(START)
  vi.clearAllMocks()
  sessionStorage.clear()
  await resetDb()
  await seedFinished('2026-11-20', [[BENCH, [[60, 10], [60, 10], [60, 8]]]])
  const s = await startSession(START)
  await addItem(s.id, BENCH)
})
afterEach(() => vi.useRealTimers())

/** 화면에 글자가 나온 뒤에 붙는 타이머·감지까지 끝나게 한다. 그 전에 시간을 건너뛰면 아무도 못 본다 (setTimeout은 진짜 시계다) */
const settle = () => act(() => new Promise<void>(done => setTimeout(done, 20)))

const pass = async (ms: number) => {
  await settle()
  act(() => {
    vi.setSystemTime(Date.now() + ms)
    vi.advanceTimersByTime(300)
  })
  await settle()
}

test('지난번 세트가 미리 깔려 있다', async () => {
  render(<Harness />)
  expect(await screen.findByRole('heading', { name: '벤치프레스' })).toBeInTheDocument()
  expect(screen.getByLabelText('1세트 무게')).toHaveValue('60')
  expect(screen.getByLabelText('3세트 횟수')).toHaveValue('8')
  expect(screen.queryByLabelText('4세트 무게')).not.toBeInTheDocument()
})

test('세트를 체크하면 휴식이 시작된다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByText('휴식 중')).toBeInTheDocument()
  expect(screen.getByRole('timer')).toHaveTextContent('1:30')
  expect((await getActiveSession())?.items[0].sets[0].done).toBe(true)
})

test('다른 앱에 다녀와도 남은 시간이 맞다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  // 화면이 '앱으로 돌아옴' 감지를 붙일 때까지 기다린다 (사람은 그보다 빨리 앱을 오갈 수 없다)
  await settle()
  act(() => {
    vi.setSystemTime(Date.now() + 60_000)
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(screen.getByRole('timer')).toHaveTextContent('0:30')
})

test('시간이 다 되면 소리와 진동이 한 번 울린다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await pass(90_000)
  expect(screen.getByText('휴식 끝')).toBeInTheDocument()
  await pass(5_000)
  expect(alarm.playBeep).toHaveBeenCalledTimes(1)
  expect(alarm.vibrate).toHaveBeenCalledTimes(1)
})

test('소리를 끈 설정이면 소리는 울리지 않는다', async () => {
  await updateSettings({ sound: false })
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await pass(90_000)
  expect(alarm.playBeep).not.toHaveBeenCalled()
  expect(alarm.vibrate).toHaveBeenCalledTimes(1)
})

test('+10초, -10초, 건너뛰기', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await userEvent.click(await screen.findByRole('button', { name: '+10초' }))
  expect(screen.getByRole('timer')).toHaveTextContent('1:40')
  await userEvent.click(screen.getByRole('button', { name: '-10초' }))
  await userEvent.click(screen.getByRole('button', { name: '-10초' }))
  expect(screen.getByRole('timer')).toHaveTextContent('1:20')
  await userEvent.click(screen.getByRole('button', { name: '건너뛰기' }))
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
  expect(alarm.playBeep).not.toHaveBeenCalled()
})

test('체크를 풀면 휴식이 멈춘다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(screen.queryByText('휴식 중')).not.toBeInTheDocument())
  expect((await getActiveSession())?.items[0].sets[0].done).toBe(false)
})

test('무게 칸에 직접 입력하고 빈 값이면 0이 된다', async () => {
  render(<Harness />)
  const input = await screen.findByLabelText('1세트 무게')
  await userEvent.clear(input)
  await userEvent.type(input, '72.5')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].weight).toBe(72.5))
  await userEvent.clear(input)
  await userEvent.tab()
  await waitFor(() => expect(input).toHaveValue('0'))
  expect((await getActiveSession())?.items[0].sets[0].weight).toBe(0)
})

test('세트 추가는 마지막 세트 값을 복사하고, 마지막 세트를 지울 수 있다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '세트 추가' }))
  expect(await screen.findByLabelText('4세트 횟수')).toHaveValue('8')
  await userEvent.click(screen.getByRole('button', { name: '마지막 세트 삭제' }))
  await waitFor(() => expect(screen.queryByLabelText('4세트 횟수')).not.toBeInTheDocument())
})

test('종목 메모가 저장된다', async () => {
  render(<Harness />)
  await userEvent.type(await screen.findByLabelText('종목 메모'), '어깨 조심')
  await userEvent.click(screen.getByRole('button', { name: '메모 저장' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].memo).toBe('어깨 조심'))
})

test('운동 중에는 화면이 꺼지지 않게 요청한다', async () => {
  const view = render(<Harness />)
  await screen.findByRole('heading', { name: '벤치프레스' })
  expect(alarm.keepAwake).toHaveBeenCalledWith(true)
  view.unmount()
  expect(alarm.keepAwake).toHaveBeenLastCalledWith(false)
})

test('세트를 빠르게 연달아 체크해도 모두 저장된다', async () => {
  render(<Harness />)
  fireEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  fireEvent.click(screen.getByRole('button', { name: '2세트 완료' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => x.done)).toEqual([true, true, false]))
})

test('기록 중에 자세 보기를 열 수 있다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 자세 보기' }))
  expect(await screen.findByRole('img', { name: '벤치프레스 자세 1' })).toBeInTheDocument()
})

test('세트마다 휴식을 바꾸면 그 세트에 저장되고, 그 세트를 마치면 그만큼 쉰다', async () => {
  render(<Harness />)
  const rest = await screen.findByLabelText('1세트 휴식')
  expect(rest).toHaveValue('1:30')
  await userEvent.clear(rest)
  await userEvent.type(rest, '150')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].restSec).toBe(150))
  expect(rest).toHaveValue('2:30')
  expect(screen.getByLabelText('2세트 휴식')).toHaveValue('1:30')
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByRole('timer')).toHaveTextContent('2:30')
})

test('종류 칸을 누르면 메뉴에서 세트 종류를 고른다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 종류: 일반' }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.click(within(dialog).getByRole('button', { name: '워밍업' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].kind).toBe('warmup'))
  expect(await screen.findByRole('button', { name: '워밍업 종류: 워밍업' })).toHaveTextContent('W')
  await userEvent.click(screen.getByRole('button', { name: '1세트 종류: 일반' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '탑세트' }))
  await userEvent.click(await screen.findByRole('button', { name: '2세트 종류: 일반' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '탑세트' }))
  // 탑세트는 하나뿐이라 먼저 고른 세트는 일반이 된다
  await waitFor(async () =>
    expect((await getActiveSession())?.items[0].sets.map(x => x.kind ?? 'normal')).toEqual(['warmup', 'normal', 'top']))
  await userEvent.click(screen.getByRole('button', { name: '워밍업 종류: 워밍업' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '일반' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].kind).toBeUndefined())
})

test('휴식 칸을 고치고 바로 완료를 눌러도 고친 휴식으로 돈다', async () => {
  render(<Harness />)
  const rest = await screen.findByLabelText('1세트 휴식')
  await userEvent.click(rest)
  // 고치는 동안에는 초로 보인다 (숫자 키패드에 콜론이 없어서)
  expect(rest).toHaveValue('90')
  await userEvent.clear(rest)
  await userEvent.type(rest, '60')
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByRole('timer')).toHaveTextContent('1:00')
})

test('휴식 칸을 비우면 이전 값으로 돌아간다', async () => {
  render(<Harness />)
  const rest = await screen.findByLabelText('1세트 휴식')
  await userEvent.clear(rest)
  await userEvent.tab()
  expect(rest).toHaveValue('1:30')
  expect((await getActiveSession())?.items[0].sets[0].restSec).toBeUndefined()
})

test('메뉴에서 이 종목의 기본 휴식을 바꾼다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /기본 휴식/ }))
  const box = await screen.findByLabelText('기본 휴식 (초)')
  await userEvent.clear(box)
  await userEvent.type(box, '120')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await db.exercises.get(BENCH))?.restSec).toBe(120))
  expect(await screen.findByLabelText('2세트 휴식')).toHaveValue('2:00')
})

test('휴식 중에 그 세트 휴식을 늘리거나 줄이면 돌고 있는 타이머에 바로 반영된다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('1:30'))
  await act(async () => {})
  await pass(30_000)
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('1:00'))
  const rest = screen.getByLabelText('1세트 휴식')
  await userEvent.clear(rest)
  await userEvent.type(rest, '120')
  await userEvent.tab()
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('1:30'))
  await userEvent.clear(rest)
  await userEvent.type(rest, '60')
  await userEvent.tab()
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('0:30'))
})

test('휴식 중에 종목 기본 휴식을 바꿔도 바로 반영된다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  expect(await screen.findByRole('timer')).toHaveTextContent('1:30')
  await userEvent.click(screen.getByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /이 종목 기본 휴식/ }))
  const input = await screen.findByLabelText('기본 휴식 (초)')
  await userEvent.clear(input)
  await userEvent.type(input, '180')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('3:00'))
})

test('휴식이 시작되면 끝나는 시각에 소리를 미리 예약해 두고, 휴식을 바꾸면 다시 예약한다 (앱을 내려도 울리게)', async () => {
  const cancel = vi.fn()
  vi.mocked(alarm.scheduleBeep).mockReturnValue(cancel)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await waitFor(() => expect(alarm.scheduleBeep).toHaveBeenLastCalledWith(START + 90_000))
  await userEvent.click(screen.getByRole('button', { name: '+10초' }))
  await waitFor(() => expect(alarm.scheduleBeep).toHaveBeenLastCalledWith(START + 100_000))
  expect(cancel).toHaveBeenCalled()
  // 예약한 소리가 울리므로 끝날 때 한 번 더 울리지 않는다
  await pass(100_000)
  expect(await screen.findByText('휴식 끝')).toBeInTheDocument()
  expect(alarm.playBeep).not.toHaveBeenCalled()
  expect(alarm.vibrate).toHaveBeenCalledTimes(1)
})

test('예약해 둔 사이 소리 장치가 멈췄으면(화면 꺼짐 등) 예약을 지우고 끝날 때 바로 울린다', async () => {
  const cancel = vi.fn()
  vi.mocked(alarm.scheduleBeep).mockReturnValue(cancel)
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await waitFor(() => expect(alarm.scheduleBeep).toHaveBeenCalled())
  vi.mocked(alarm.audioRunning).mockReturnValue(false)
  await pass(90_000)
  expect(await screen.findByText('휴식 끝')).toBeInTheDocument()
  expect(cancel).toHaveBeenCalled()
  expect(alarm.playBeep).toHaveBeenCalledTimes(1)
  vi.mocked(alarm.audioRunning).mockReturnValue(true)
})

test('휴식 중에 운동 화면을 나가도(달력·식단 등) 예약한 알람은 지우지 않는다', async () => {
  const cancel = vi.fn()
  vi.mocked(alarm.scheduleBeep).mockReturnValue(cancel)
  const view = render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await waitFor(() => expect(alarm.scheduleBeep).toHaveBeenCalledTimes(1))
  view.unmount()
  expect(cancel).not.toHaveBeenCalled()
  // 돌아오면 같은 예약을 그대로 쓴다
  render(<Harness />)
  await screen.findByText('휴식 중')
  expect(alarm.scheduleBeep).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByRole('button', { name: '건너뛰기' }))
  await waitFor(() => expect(cancel).toHaveBeenCalled())
})

test('휴대폰 알림을 켜 두면 휴식이 끝날 때 알림도 보내고, 휴식을 닫으면 알림을 치운다', async () => {
  await updateSettings({ notify: true })
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  expect(alarm.notifyRestEnd).not.toHaveBeenCalled()
  await pass(90_000)
  expect(await screen.findByText('휴식 끝')).toBeInTheDocument()
  expect(alarm.notifyRestEnd).toHaveBeenCalledTimes(1)
  vi.mocked(alarm.clearRestNotice).mockClear()
  await userEvent.click(screen.getByRole('button', { name: '닫기' }))
  await waitFor(() => expect(alarm.clearRestNotice).toHaveBeenCalled())
  await updateSettings({ notify: false })
})

test('휴식 중에 앱을 내리면 남은 시간을 알림으로 띄우고, 돌아오면 치운다', async () => {
  await updateSettings({ notify: true })
  vi.mocked(alarm.notifyState).mockReturnValue('granted')
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  expect(screen.queryByRole('button', { name: /앱을 내려도 남은 시간 보기/ })).not.toBeInTheDocument()
  const setVisibility = (v: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { value: v, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  setVisibility('hidden')
  await waitFor(() => expect(alarm.notifyRestRunning).toHaveBeenCalledWith(START + 90_000, 90))
  vi.mocked(alarm.clearRestNotice).mockClear()
  setVisibility('visible')
  await waitFor(() => expect(alarm.clearRestNotice).toHaveBeenCalled())
  vi.mocked(alarm.notifyState).mockReturnValue('unsupported')
  await updateSettings({ notify: false })
})

test('알림을 아직 안 켰으면 휴식 바에서 바로 켤 수 있다', async () => {
  vi.mocked(alarm.notifyState).mockReturnValue('default')
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await userEvent.click(await screen.findByRole('button', { name: /앱을 내려도 남은 시간 보기/ }))
  await waitFor(async () => expect((await getSettings()).notify).toBe(true))
  vi.mocked(alarm.notifyState).mockReturnValue('unsupported')
  await updateSettings({ notify: false })
})

test('휴식을 줄여 바로 끝나도 소리가 난다', async () => {
  vi.mocked(alarm.scheduleBeep).mockReturnValue(vi.fn())
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await waitFor(() => expect(alarm.scheduleBeep).toHaveBeenCalled())
  await pass(85_000)
  await userEvent.click(screen.getByRole('button', { name: '-10초' }))
  expect(await screen.findByText('휴식 끝')).toBeInTheDocument()
  expect(alarm.playBeep).toHaveBeenCalledTimes(1)
})

test('소리를 끈 설정이면 소리를 예약하지 않는다', async () => {
  await updateSettings({ sound: false })
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  expect(alarm.scheduleBeep).not.toHaveBeenCalled()
})

test('완료 전에 횟수를 줄이면 계획을 고친 것이고, 완료한 뒤 줄이면 실패 세트가 된다', async () => {
  render(<Harness />)
  const reps = await screen.findByLabelText('1세트 횟수')
  // 오늘은 8회로 하기로 계획을 고친다
  await userEvent.clear(reps)
  await userEvent.type(reps, '8')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].reps).toBe(8))
  expect(screen.getByRole('button', { name: '1세트 종류: 일반' })).toBeInTheDocument()
  // 하고 나서 6회밖에 못 했다
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.clear(reps)
  await userEvent.type(reps, '6')
  await userEvent.tab()
  expect(await screen.findByRole('button', { name: '1세트 종류: 실패' })).toBeInTheDocument()
  expect(screen.getByLabelText('1세트 계획 8회')).toHaveTextContent('8')
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0]).toMatchObject({ reps: 6, target: 8, failed: true, done: true }))
  // 완료를 풀고 다시 눌러도 실패 기록은 남는다
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0]).toMatchObject({ reps: 6, target: 8, failed: true, done: true }))
  expect(screen.getByRole('button', { name: '1세트 종류: 실패' })).toBeInTheDocument()
})

test('종류에서 실패를 고르고 횟수를 고치면, 계획 횟수는 그어지고 실제 횟수가 남는다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 종류: 일반' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^실패/ }))
  const reps = screen.getByLabelText('1세트 횟수')
  // 고르자마자 횟수 칸으로 간다
  await waitFor(() => expect(reps).toHaveFocus())
  await userEvent.clear(reps)
  await userEvent.type(reps, '7')
  await userEvent.tab()
  expect(await screen.findByLabelText('1세트 계획 10회')).toHaveTextContent('10')
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0]).toMatchObject({ reps: 7, target: 10, failed: true, done: false }))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0]).toMatchObject({ reps: 7, target: 10, failed: true, done: true }))
  // 실패를 다시 누르면 풀리고 계획 횟수로 돌아간다
  await userEvent.click(screen.getByRole('button', { name: '1세트 종류: 실패' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^실패/ }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0]).toMatchObject({ reps: 10 }))
  expect((await getActiveSession())?.items[0].sets[0].failed).toBeFalsy()
})
