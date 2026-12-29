import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addItem, addExercise, startSession, updateSession } from '@/db/repo'
import type { SetEntry } from '@/domain/types'
import { resetDb } from '@/test/fixtures'
import { WorkoutHarness } from './testHarness'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

beforeEach(async () => {
  sessionStorage.clear()
  localStorage.clear()
  await resetDb()
})

const setMax = async (text: string) => {
  await userEvent.click(await screen.findByRole('button', { name: '티바로우 메뉴' }))
  await userEvent.click(await screen.findByRole('button', { name: /자동 휴식 최대/ }))
  const box = await screen.findByLabelText('최대 휴식 (분:초)')
  await userEvent.clear(box)
  if (text) await userEvent.type(box, text)
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }))
}

test('티바로우 탑세트는 실패해도 3분을 넘지 않고, 최대를 고치거나 비워 기본으로 돌릴 수 있다', async () => {
  const ex = await addExercise({ name: '티바로우', part: 'back', mode: 'weight_reps' })
  const session = await startSession(Date.now())
  const top: SetEntry = { weight: 60, reps: 5, target: 8, failed: true, sec: null, km: null, done: false, kind: 'top', restAuto: 'normal' }
  await addItem(session.id, ex.id)
  await updateSession(session.id, s => ({ ...s, items: s.items.map(it => ({ ...it, main: true, method: 'top_backoff', sets: [top] })) }))
  render(<WorkoutHarness />)
  expect(await screen.findByDisplayValue('3:00')).toBeInTheDocument()
  await setMax('2:30')
  expect(await screen.findByDisplayValue('2:30')).toBeInTheDocument()
  await setMax('')
  await waitFor(async () => expect((await db.exercises.get(ex.id))!.restMaxSec).toBeUndefined())
  expect(await screen.findByDisplayValue('3:00')).toBeInTheDocument()
})
