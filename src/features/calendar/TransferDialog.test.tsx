import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getPlan, sessionsOn, updatePlan } from '@/db/repo'
import { BENCH, resetDb, seedFinished, SQUAT } from '@/test/fixtures'
import { TransferDialog } from './TransferDialog'

const TODAY = '2026-11-28'
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
  await seedFinished('2026-11-27', [[SQUAT, [[80, 8]]]], 52)
})
afterEach(() => vi.useRealTimers())

const plan = (date: string, ...ids: string[]) =>
  updatePlan(date, p => ({ ...p, items: ids.map(exerciseId => ({ exerciseId, sets: [{ weight: 60, reps: 8, sec: null, km: null, done: false }], memo: '' })) }))
const open = (from: string, to: string) => {
  const onDone = vi.fn()
  render(<TransferDialog from={from} to={to} todayKey={TODAY} onDone={onDone} onClose={() => {}} />)
  return onDone
}
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const planIds = async (d: string) => (await getPlan(d))?.items.map(i => i.exerciseId)

test('기록을 이동하면 원래 날에서 없어지고 시간·세트는 그대로다', async () => {
  const [before] = await sessionsOn('2026-11-27')
  const done = open('2026-11-27', '2026-11-25')
  await press('이동')
  await waitFor(() => expect(done).toHaveBeenCalledWith('2026-11-25'))
  expect(await sessionsOn('2026-11-27')).toEqual([])
  const [after] = await sessionsOn('2026-11-25')
  expect(after).toMatchObject({ id: before.id, items: before.items })
  expect(after.endedAt! - after.startedAt).toBe(52 * 60_000)
  expect(before.startedAt - after.startedAt).toBe(2 * 86_400_000)
})

test('기록을 복사하면 두 날에 다 있고 서로 다른 기록이다', async () => {
  const done = open('2026-11-27', '2026-11-25')
  await press('복사')
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect((await sessionsOn('2026-11-27'))[0].id).not.toBe((await sessionsOn('2026-11-25'))[0].id)
})

test('오늘로 옮겨도 아직 오지 않은 시각이 되지 않는다', async () => {
  const done = open('2026-11-27', TODAY)
  await press('이동')
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect((await sessionsOn(TODAY))[0].endedAt).toBeLessThanOrEqual(Date.now())
})

test('기록을 미래로 끌면 계획으로 복사만 된다', async () => {
  const done = open('2026-11-27', '2026-11-30')
  expect(await screen.findByRole('button', { name: '이동' })).toBeDisabled()
  await press('계획으로 복사')
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(await planIds('2026-11-30')).toEqual([SQUAT])
  expect(await sessionsOn('2026-11-27')).toHaveLength(1)
})

test('계획을 이동하면 있던 계획 뒤에 더하고 원래 날에서는 없앤다', async () => {
  await plan('2026-11-29', BENCH)
  await plan('2026-11-30', SQUAT)
  const done = open('2026-11-29', '2026-11-30')
  expect(await screen.findByRole('status')).toHaveTextContent('계획 뒤에 더합니다')
  await press('이동')
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(await planIds('2026-11-30')).toEqual([SQUAT, BENCH])
  expect(await planIds('2026-11-29')).toBeUndefined()
})

test('계획은 지난 날로 못 옮기고, 날짜를 고쳐 다음 달로 보낼 수 있다', async () => {
  await plan('2026-11-29', BENCH)
  const done = open('2026-11-29', '2026-11-26')
  expect(await screen.findByRole('button', { name: '이동' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '복사' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('옮길 날짜'), { target: { value: '2026-12-02' } })
  await waitFor(() => expect(screen.getByRole('button', { name: '복사' })).toBeEnabled())
  await press('복사')
  await waitFor(() => expect(done).toHaveBeenCalledWith('2026-12-02'))
  expect(await planIds('2026-12-02')).toEqual([BENCH])
  expect(await planIds('2026-11-29')).toEqual([BENCH])
})

test('기록을 오늘로 복사하면 완료 기록이 아니라 계획이 된다', async () => {
  const done = open('2026-11-27', TODAY)
  await press('계획으로 복사')
  await waitFor(() => expect(done).toHaveBeenCalledWith(TODAY))
  expect(await sessionsOn(TODAY)).toEqual([])
  const items = (await getPlan(TODAY))!.items
  expect(items.map(i => i.exerciseId)).toEqual([SQUAT])
  expect(items[0].sets).toMatchObject([{ weight: 80, reps: 8, done: false }])
  expect(await sessionsOn('2026-11-27')).toHaveLength(1)
})

test('오늘 이미 한 종목은 계획에 보이지 않는다고 알려 준다', async () => {
  await seedFinished(TODAY, [[SQUAT, [[80, 8]]]], 30)
  open('2026-11-27', TODAY)
  expect(await screen.findByRole('status')).toHaveTextContent('이미 한 종목')
})

test('제자리에 놓으면 확인을 거쳐 그 날 기록만 지운다', async () => {
  await seedFinished('2026-11-26', [[BENCH, [[60, 8]]]], 30)
  const done = open('2026-11-27', '2026-11-27')
  await press('이 날 기록 삭제')
  expect(await sessionsOn('2026-11-27')).toHaveLength(1)
  await press('지우기')
  await waitFor(() => expect(done).toHaveBeenCalledWith('2026-11-27'))
  expect(await sessionsOn('2026-11-27')).toEqual([])
  expect(await sessionsOn('2026-11-26')).toHaveLength(1)
})

test('계획도 지울 수 있고, 아니요를 누르면 그대로다. 다른 날에 놓으면 삭제 버튼이 없다', async () => {
  await plan('2026-11-29', BENCH)
  const done = open('2026-11-29', '2026-11-29')
  await press('이 날 계획 삭제')
  await press('아니요')
  expect(await planIds('2026-11-29')).toEqual([BENCH])
  await press('이 날 계획 삭제')
  await press('지우기')
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(await planIds('2026-11-29')).toBeUndefined()
  open('2026-11-27', '2026-11-28')
  expect(await screen.findByRole('button', { name: '이동' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '이 날 기록 삭제' })).toBeNull()
})
