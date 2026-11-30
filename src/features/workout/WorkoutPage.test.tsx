import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addItem, getActiveSession, getSession, saveSession, sessionsOn, startSession } from '@/db/repo'
import * as alarm from '@/lib/alarm'
import { BENCH, renderAt, resetDb, seedFinished, SQUAT } from '@/test/fixtures'
import { WorkoutPage } from './WorkoutPage'

vi.mock('@/lib/alarm', () => ({ primeAudio: vi.fn(), playBeep: vi.fn(), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const NOW = new Date(2026, 10, 28, 9, 0).getTime()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  sessionStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const where = () => screen.getByTestId('location').textContent

async function pickBench({ preStretch = true } = {}) {
  await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
  if (preStretch) await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
  await userEvent.click(await screen.findByRole('button', { name: /^벤치프레스 Barbell Bench Press - Medium/ }))
  await screen.findByRole('heading', { name: '벤치프레스' })
}

test('전체 흐름: 부위 → 종목 → 세트 체크 → 끝내기 → 달력', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  expect((await getActiveSession())?.items[0].exerciseId).toBe(BENCH)
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  await waitFor(() => expect(where()).toBe('/'))
  const saved = await sessionsOn('2026-11-28')
  expect(saved).toHaveLength(1)
  expect(saved[0].items[0].sets).toHaveLength(1)
  expect(await getActiveSession()).toBeUndefined()
})

test('「다음 종목」은 부위 선택으로 돌아가고 한 종목은 아래에 남는다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '다음 종목' }))
  expect(await screen.findByText('오늘 한 종목')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /벤치프레스.*1세트/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^하체/ })).toBeInTheDocument()
})

test('완료 세트 없이 끝내면 저장하지 않고 안내한다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  expect(await screen.findByText('완료한 세트가 없어 저장하지 않았습니다.')).toBeInTheDocument()
  expect(await db.sessions.count()).toBe(0)
})

test('진행 중인 운동이 있으면 마지막 종목 기록 화면으로 바로 연다', async () => {
  const s = await startSession(NOW - 600_000)
  await addItem(s.id, BENCH)
  await addItem(s.id, SQUAT)
  renderAt(<WorkoutPage />, '/workout')
  expect(await screen.findByRole('heading', { name: '스쿼트' })).toBeInTheDocument()
})

test('어제 시작해 끝내지 않은 운동이 있으면 저장할지 묻는다', async () => {
  const s = await startSession(new Date(2026, 10, 27, 20, 0).getTime())
  const withItem = await addItem(s.id, BENCH)
  withItem.items[0].sets[0].done = true
  await saveSession(withItem)
  renderAt(<WorkoutPage />, '/workout')
  expect(await screen.findByText('어제 운동을 저장할까요?')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  expect(await screen.findByRole('button', { name: /^가슴/ })).toBeInTheDocument()
  expect(await sessionsOn('2026-11-27')).toHaveLength(1)
  expect(await getActiveSession()).toBeUndefined()
})

test('어제 운동을 버릴 수도 있다', async () => {
  const s = await startSession(new Date(2026, 10, 27, 20, 0).getTime())
  const withItem = await addItem(s.id, BENCH)
  withItem.items[0].sets[0].done = true
  await saveSession(withItem)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '버리기' }))
  const dialog = await screen.findByRole('dialog')
  expect(await db.sessions.count()).toBe(1)
  await userEvent.click(within(dialog).getByRole('button', { name: '버리기' }))
  expect(await screen.findByRole('button', { name: /^가슴/ })).toBeInTheDocument()
  expect(await db.sessions.count()).toBe(0)
})

test('지난 날짜에 기록을 추가하면 그 날짜에 저장되고 휴식은 뜨지 않는다', async () => {
  renderAt(<WorkoutPage />, '/workout?date=2026-11-20')
  await pickBench({ preStretch: false })
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  await waitFor(() => expect(where()).toBe('/'))
  expect(await sessionsOn('2026-11-20')).toHaveLength(1)
  expect(await sessionsOn('2026-11-28')).toHaveLength(0)
  expect(await getActiveSession()).toBeUndefined()
})

test('끝난 운동을 수정하면 날짜와 시각은 그대로다', async () => {
  const s = await seedFinished('2026-11-25', [[SQUAT, [[80, 8]]]], 45)
  renderAt(<WorkoutPage />, `/workout?edit=${s.id}`)
  await userEvent.click(await screen.findByRole('button', { name: /스쿼트.*1세트/ }))
  await userEvent.click(await screen.findByRole('button', { name: '1세트 무게 늘리기' }))
  await waitFor(async () => expect((await getSession(s.id))?.items[0].sets[0].weight).toBe(82.5))
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  await waitFor(() => expect(where()).toBe('/'))
  const after = await getSession(s.id)
  expect(after?.date).toBe('2026-11-25')
  expect(after?.startedAt).toBe(s.startedAt)
  expect(after?.endedAt).toBe(s.endedAt)
})

test('운동 전체 메모가 저장된다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.type(await screen.findByLabelText('운동 메모'), '컨디션 좋음')
  await userEvent.click(screen.getByRole('button', { name: '저장하고 달력 보기' }))
  await waitFor(() => expect(where()).toBe('/'))
  expect((await sessionsOn('2026-11-28'))[0].memo).toBe('컨디션 좋음')
})

test('자정을 넘겨도 하던 운동은 끊기지 않는다', async () => {
  const s = await startSession(new Date(2026, 10, 27, 23, 40).getTime())
  await addItem(s.id, BENCH)
  vi.setSystemTime(new Date(2026, 10, 28, 0, 2))
  renderAt(<WorkoutPage />, '/workout')
  expect(await screen.findByRole('heading', { name: '벤치프레스' })).toBeInTheDocument()
  expect(screen.queryByText(/운동을 저장할까요/)).not.toBeInTheDocument()
  expect(await getActiveSession()).toBeDefined()
})

test('휴식 중에 다음 종목을 눌러도 휴식 표시와 알람이 이어진다', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(NOW)
  vi.mocked(alarm.playBeep).mockClear()
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await userEvent.click(screen.getByRole('button', { name: '다음 종목' }))
  expect(await screen.findByText('오늘 한 종목')).toBeInTheDocument()
  expect(screen.getByText('휴식 중')).toBeInTheDocument()
  act(() => {
    vi.setSystemTime(Date.now() + 90_000)
    vi.advanceTimersByTime(300)
  })
  expect(screen.getByText('휴식 끝')).toBeInTheDocument()
  expect(alarm.playBeep).toHaveBeenCalledTimes(1)
})

test('이전 운동에서 남은 휴식 표시는 새 운동에 나오지 않는다', async () => {
  sessionStorage.setItem('restEndAt', String(NOW - 600_000))
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  expect(screen.queryByText('휴식 끝')).not.toBeInTheDocument()
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()
})
