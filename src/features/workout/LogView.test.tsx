import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useActiveSession } from '@/db/hooks'
import { addItem, getActiveSession, startSession, updateSettings } from '@/db/repo'
import { db } from '@/db/db'
import * as alarm from '@/lib/alarm'
import { BENCH, resetDb, seedFinished } from '@/test/fixtures'
import { LogView } from './LogView'
import { useRestDock } from './RestDock'

vi.mock('@/lib/alarm', () => ({ primeAudio: vi.fn(), playBeep: vi.fn(), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const START = new Date(2026, 10, 28, 9, 0).getTime()

function Harness({ editing = false, onNext = () => {}, onFinish = () => {} }) {
  const session = useActiveSession()
  const dock = useRestDock()
  if (!session) return null
  return (
    <MemoryRouter>
      {dock.bar}
      <LogView
        session={session} itemIndex={0} editing={editing}
        onRestStart={dock.start} onRestStop={dock.stop} onNext={onNext} onFinish={onFinish}
      />
    </MemoryRouter>
  )
}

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

const pass = (ms: number) =>
  act(() => {
    vi.setSystemTime(Date.now() + ms)
    vi.advanceTimersByTime(300)
  })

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

test('무게 +는 설정 단위만큼 오르고 바로 저장된다', async () => {
  await updateSettings({ weightStep: 5 })
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 무게 늘리기' }))
  await waitFor(() => expect(screen.getByLabelText('1세트 무게')).toHaveValue('65'))
  expect((await getActiveSession())?.items[0].sets[0].weight).toBe(65)
})

test('횟수 -는 1 아래로 내려가지 않는다', async () => {
  render(<Harness />)
  const minus = await screen.findByRole('button', { name: '3세트 횟수 줄이기' })
  for (let i = 0; i < 9; i++) await userEvent.click(minus)
  await waitFor(() => expect(screen.getByLabelText('3세트 횟수')).toHaveValue('1'))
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

test('종목 쉬는 시간을 바꾸면 그 종목에 저장된다', async () => {
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '쉬는 시간 늘리기' }))
  expect(await screen.findByText('100초')).toBeInTheDocument()
  expect((await db.exercises.get(BENCH))?.restSec).toBe(100)
})

test('종목 메모가 저장된다', async () => {
  render(<Harness />)
  await userEvent.type(await screen.findByLabelText('종목 메모'), '어깨 조심')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].memo).toBe('어깨 조심'))
})

test('운동 중에는 화면이 꺼지지 않게 요청한다', async () => {
  const view = render(<Harness />)
  await screen.findByRole('heading', { name: '벤치프레스' })
  expect(alarm.keepAwake).toHaveBeenCalledWith(true)
  view.unmount()
  expect(alarm.keepAwake).toHaveBeenLastCalledWith(false)
})

test('수정 중에는 세트를 체크해도 휴식이 뜨지 않는다', async () => {
  render(<Harness editing />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].done).toBe(true))
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
})

test('다음 종목과 운동 끝내기 버튼', async () => {
  const onNext = vi.fn()
  const onFinish = vi.fn()
  render(<Harness onNext={onNext} onFinish={onFinish} />)
  await userEvent.click(await screen.findByRole('button', { name: '다음 종목' }))
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  expect(onNext).toHaveBeenCalledTimes(1)
  expect(onFinish).toHaveBeenCalledTimes(1)
})

test('+를 빠르게 연달아 눌러도 누른 만큼 오른다', async () => {
  render(<Harness />)
  const plus = await screen.findByRole('button', { name: '1세트 무게 늘리기' })
  fireEvent.click(plus)
  fireEvent.click(plus)
  fireEvent.click(plus)
  await waitFor(() => expect(screen.getByLabelText('1세트 무게')).toHaveValue('67.5'))
  expect((await getActiveSession())?.items[0].sets[0].weight).toBe(67.5)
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
