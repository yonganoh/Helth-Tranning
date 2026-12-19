import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addItem, getActiveSession, startSession } from '@/db/repo'
import { resetDb, seedFinished } from '@/test/fixtures'
import { WorkoutHarness } from './testHarness'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const START = new Date(2026, 10, 28, 9, 0).getTime()

const Harness = WorkoutHarness

async function open(exerciseId: string) {
  const s = await startSession(START)
  await addItem(s.id, exerciseId)
  return render(<Harness />)
}

const firstSet = async () => (await getActiveSession())?.items[0].sets[0]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(START)
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const pass = (ms: number) =>
  act(() => {
    vi.setSystemTime(Date.now() + ms)
    vi.advanceTimersByTime(300)
  })

describe('시간으로 기록하는 종목', () => {
  test('세트마다 초를 적고 체크하면 휴식이 시작된다', async () => {
    await open('Plank')
    expect(await screen.findByLabelText('1세트 시간')).toHaveValue('30')
    expect(screen.queryByLabelText('1세트 횟수')).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('1세트 시간'))
    await userEvent.type(screen.getByLabelText('1세트 시간'), '35')
    await userEvent.tab()
    await waitFor(async () => expect((await firstSet())?.sec).toBe(35))
    await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
    expect(await screen.findByText('휴식 중')).toBeInTheDocument()
  })

  test('스톱워치로 잰 시간이 그 세트에 들어간다', async () => {
    await open('Plank')
    await userEvent.click(await screen.findByRole('button', { name: '1세트 스톱워치 시작' }))
    await pass(47_000)
    expect(screen.getByLabelText('1세트 시간')).toHaveValue('47')
    await userEvent.click(screen.getByRole('button', { name: '1세트 스톱워치 멈춤' }))
    await waitFor(async () => expect(await firstSet()).toMatchObject({ sec: 47, done: true }))
    expect(await screen.findByText('휴식 중')).toBeInTheDocument()
  })

  test('스톱워치는 다른 앱에 다녀와도 실제 시간만큼 흐른다', async () => {
    await open('Plank')
    await userEvent.click(await screen.findByRole('button', { name: '1세트 스톱워치 시작' }))
    act(() => {
      vi.setSystemTime(Date.now() + 120_000)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByLabelText('1세트 시간')).toHaveValue('120')
  })
})

describe('유산소', () => {
  test('시간과 거리를 한 줄로 적고, 체크해도 휴식이 뜨지 않는다', async () => {
    await open('cardio-treadmill')
    const time = await screen.findByLabelText('1번 시간')
    await userEvent.clear(time)
    await userEvent.type(time, '32:10')
    await userEvent.tab()
    const km = screen.getByLabelText('1번 거리')
    await userEvent.type(km, '5.2')
    await userEvent.tab()
    await waitFor(async () => expect(await firstSet()).toMatchObject({ sec: 1930, km: 5.2 }))
    await userEvent.click(screen.getByRole('button', { name: '1번 완료' }))
    await waitFor(async () => expect((await firstSet())?.done).toBe(true))
    expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
    expect(screen.queryByText('이 종목 쉬는 시간')).not.toBeInTheDocument()
  })

  test('분만 적어도 되고 거리는 비워 둘 수 있다', async () => {
    await open('cardio-stepmill')
    const time = await screen.findByLabelText('1번 시간')
    await userEvent.clear(time)
    await userEvent.type(time, '20')
    await userEvent.tab()
    await waitFor(() => expect(time).toHaveValue('20:00'))
    expect((await firstSet())?.km).toBeNull()
  })

  test('스톱워치로 잰 시간이 들어간다', async () => {
    await open('cardio-cycle')
    await userEvent.click(await screen.findByRole('button', { name: '1번 스톱워치 시작' }))
    await pass(600_000)
    await userEvent.click(screen.getByRole('button', { name: '1번 스톱워치 멈춤' }))
    await waitFor(async () => expect(await firstSet()).toMatchObject({ sec: 600, done: true }))
    expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('1번 시간')).toHaveValue('10:00'))
  })
})

describe('맨몸 운동의 추가 중량', () => {
  test('처음에는 횟수만 보이고, 추가 중량을 켜면 무게 칸이 생긴다', async () => {
    await open('Pullups')
    expect(await screen.findByLabelText('1세트 횟수')).toBeInTheDocument()
    expect(screen.queryByLabelText('1세트 무게')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '추가 중량 쓰기' }))
    expect(await screen.findByLabelText('1세트 무게')).toHaveValue('0')
    await userEvent.clear(screen.getByLabelText('1세트 무게'))
    await userEvent.type(screen.getByLabelText('1세트 무게'), '2.5')
    await userEvent.tab()
    await waitFor(async () => expect((await firstSet())?.weight).toBe(2.5))
    await userEvent.click(screen.getByRole('button', { name: '추가 중량 빼기' }))
    await waitFor(async () => expect((await firstSet())?.weight).toBeNull())
  })

  test('지난번에 추가 중량을 썼으면 다음에도 무게 칸이 보인다', async () => {
    await seedFinished('2026-11-20', [['Pullups', [[10, 8]]]])
    await open('Pullups')
    expect(await screen.findByLabelText('1세트 무게')).toHaveValue('10')
  })
})

describe('스톱워치를 멈추지 않았을 때', () => {
  test('재는 중에 완료를 누르면 잰 시간이 들어가고 스톱워치가 멈춘다', async () => {
    await open('cardio-treadmill')
    await userEvent.click(await screen.findByRole('button', { name: '1번 스톱워치 시작' }))
    await pass(2_400_000)
    await userEvent.click(screen.getByRole('button', { name: '1번 완료' }))
    await waitFor(async () => expect(await firstSet()).toMatchObject({ sec: 2400, done: true }))
    expect(screen.getByRole('button', { name: '1번 스톱워치 시작' })).toBeInTheDocument()
  })

  test('재는 중에 운동 끝내기를 눌러도 잰 시간이 완료로 남는다', async () => {
    await open('cardio-treadmill')
    await userEvent.click(await screen.findByRole('button', { name: '1번 스톱워치 시작' }))
    await pass(600_000)
    await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
    await waitFor(async () => expect(await firstSet()).toMatchObject({ sec: 600, done: true }))
    expect(await screen.findByRole('heading', { name: '운동 끝내기' })).toBeInTheDocument()
  })

  test('재던 줄을 지우면 스톱워치도 사라진다', async () => {
    await open('Plank')
    await userEvent.click(await screen.findByRole('button', { name: '3세트 스톱워치 시작' }))
    await userEvent.click(screen.getByRole('button', { name: '마지막 세트 삭제' }))
    await waitFor(() => expect(screen.queryByLabelText('3세트 시간')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /스톱워치 멈춤/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '1세트 스톱워치 시작' }))
    expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
  })

  test('앱이 꺼졌다 켜져도 재던 시간이 이어진다', async () => {
    const view = await open('cardio-cycle')
    await userEvent.click(await screen.findByRole('button', { name: '1번 스톱워치 시작' }))
    view.unmount()
    sessionStorage.clear() // 앱이 꺼지면 탭 저장소는 비워진다
    vi.setSystemTime(Date.now() + 900_000)
    render(<Harness />)
    expect(await screen.findByRole('button', { name: '1번 스톱워치 멈춤' })).toBeInTheDocument()
    expect(screen.getByLabelText('1번 시간')).toHaveValue('15:00')
  })
})

test('재는 중에 종목 순서를 바꿔도 잰 시간은 그 종목에 들어간다', async () => {
  const s = await startSession(START)
  await addItem(s.id, 'Plank')
  await addItem(s.id, 'cardio-cycle')
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 스톱워치 시작' }))
  await pass(40_000)
  await userEvent.click(screen.getByRole('button', { name: '플랭크 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '아래로' }))
  // 순서가 바뀌면 플랭크 카드가 아래로 내려간다 (화면이 바뀌는 것으로 기다린다)
  await waitFor(() => expect(screen.getAllByRole('region').at(-1)).toHaveAccessibleName('플랭크'))
  expect((await getActiveSession())?.items[1].exerciseId).toBe('Plank')
  await userEvent.click(await screen.findByRole('button', { name: '1세트 스톱워치 멈춤' }))
  await waitFor(async () => expect((await getActiveSession())?.items[1].sets[0]).toMatchObject({ sec: 40, done: true }))
  expect((await getActiveSession())?.items[0].sets[0].done).toBe(false)
})

test('재는 중인 종목을 지우면 스톱워치도 그만두고 다른 종목에 시간이 들어가지 않는다', async () => {
  const s = await startSession(START)
  await addItem(s.id, 'Plank')
  await addItem(s.id, 'cardio-cycle')
  render(<Harness />)
  await userEvent.click(await screen.findByRole('button', { name: '1세트 스톱워치 시작' }))
  await pass(30_000)
  await userEvent.click(screen.getByRole('button', { name: '플랭크 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '종목 삭제' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: '플랭크' })).not.toBeInTheDocument())
  const left = (await getActiveSession())!.items
  expect(left.map(i => i.exerciseId)).toEqual(['cardio-cycle'])
  expect(left[0].sets[0]).toMatchObject({ sec: 0, done: false })
  expect(screen.queryByRole('button', { name: /스톱워치 멈춤/ })).not.toBeInTheDocument()
})
