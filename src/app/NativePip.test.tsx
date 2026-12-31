import { act, render, screen, waitFor } from '@testing-library/react'
import { addItem, startSession } from '@/db/repo'
import { resetDb } from '@/test/fixtures'
import { RestAlarm } from '@/lib/native'
import { NativePip } from './NativePip'

vi.mock('@/lib/native', () => ({ isNative: true, RestAlarm: { setPip: vi.fn(async () => {}) } }))

const pipChange = (pip: boolean) =>
  act(() => {
    const ev = new Event('pipchange') as Event & { pip: boolean }
    ev.pip = pip
    window.dispatchEvent(ev)
  })

beforeEach(async () => {
  await resetDb()
  sessionStorage.clear()
  vi.clearAllMocks()
})

test('운동 중일 때만 앱을 떠나면 작은 창이 되게 한다', async () => {
  render(<NativePip />)
  await waitFor(() => expect(RestAlarm.setPip).toHaveBeenLastCalledWith({ enabled: false }))
  const s = await startSession(Date.now())
  await addItem(s.id, 'Barbell_Squat')
  await waitFor(() => expect(RestAlarm.setPip).toHaveBeenLastCalledWith({ enabled: true }))
})

test('작은 창에서는 남은 휴식 시간을, 휴식이 아니면 지금 할 종목과 세트를 보여 준다', async () => {
  const s = await startSession(Date.now())
  await addItem(s.id, 'Barbell_Squat')
  sessionStorage.setItem('restEndAt', String(Date.now() + 75_000))
  render(<NativePip />)
  expect(screen.queryByRole('timer', { name: '작은 창' })).not.toBeInTheDocument()
  pipChange(true)
  expect(await screen.findByText('휴식 중')).toBeInTheDocument()
  expect(screen.getByText(/^1:1[45]$/)).toBeInTheDocument()
  sessionStorage.removeItem('restEndAt')
  pipChange(false)
  pipChange(true)
  expect(await screen.findByText('운동 중')).toBeInTheDocument()
  expect(await screen.findByText('1/3세트')).toBeInTheDocument()
  pipChange(false)
  expect(screen.queryByRole('timer', { name: '작은 창' })).not.toBeInTheDocument()
})
