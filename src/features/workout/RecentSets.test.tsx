import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addItem, getActiveSession, startSession, updateSession } from '@/db/repo'
import type { SetEntry } from '@/domain/types'
import { BENCH, resetDb } from '@/test/fixtures'
import { WorkoutHarness } from './testHarness'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const START = new Date(2026, 10, 28, 9, 0).getTime()
const s = (weight: number, reps: number, more: Partial<SetEntry> = {}): SetEntry => ({ weight, reps, sec: null, km: null, done: true, ...more })
async function past(day: number, sets: SetEntry[]) {
  const at = new Date(2026, 10, day, 10).getTime()
  await db.sessions.add({ id: crypto.randomUUID(), date: `2026-11-${day}`, startedAt: at, endedAt: at + 1000, memo: '', stretchPre: [], stretchPost: [], items: [{ exerciseId: BENCH, sets, memo: '' }] })
}
const item = async () => (await getActiveSession())!.items[0]
const openDialog = async () => userEvent.click(await screen.findByRole('button', { name: '최근 세트 불러오기' }))

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

test('고른 날의 무게·횟수·쉬는 시간·종류가 완료 전 세트로 깔린다', async () => {
  await past(20, [s(40, 10, { kind: 'warmup' }), s(70, 8, { restSec: 15 }), s(70, 5, { target: 8, failed: true, rir: 0 })])
  await past(25, [s(60, 12)])
  const session = await startSession(START)
  await addItem(session.id, BENCH)
  render(<WorkoutHarness />)
  await openDialog()
  const days = (await screen.findAllByRole('button', { name: /11월/ })).map(b => b.textContent)
  expect(days[0]).toContain('11월 25일')
  await userEvent.click(screen.getByRole('button', { name: /11월 20일/ }))
  await waitFor(async () => expect((await item()).sets).toHaveLength(3))
  expect((await item()).sets).toEqual([
    s(40, 10, { kind: 'warmup', done: false }),
    s(70, 8, { restSec: 15, done: false }),
    s(70, 8, { done: false }),
  ])
})

test('완료한 세트는 그대로 두고 남은 세트만 바꾼다', async () => {
  await past(20, [s(70, 8), s(72.5, 6), s(75, 4)])
  await past(25, [s(60, 12)])
  const session = await startSession(START)
  await addItem(session.id, BENCH, [s(50, 10), s(50, 10)])
  await updateSession(session.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: it.sets.map((e, i) => ({ ...e, done: i === 0 })) })) }))
  render(<WorkoutHarness />)
  await openDialog()
  expect(await screen.findByRole('button', { name: /11월 25일/ })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: /11월 20일/ }))
  await waitFor(async () => expect((await item()).sets.map(x => [x.weight, x.reps, x.done])).toEqual([[50, 10, true], [72.5, 6, false], [75, 4, false]]))
})

test('기록이 없으면 없다고 알려 준다', async () => {
  const session = await startSession(START)
  await addItem(session.id, BENCH)
  render(<WorkoutHarness />)
  await openDialog()
  expect(await screen.findByText('아직 끝낸 기록이 없습니다.')).toBeInTheDocument()
})
