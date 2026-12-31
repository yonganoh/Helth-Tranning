import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { listConditions, saveCondition } from '@/db/condition'
import { addItem, addRoutine, allRoutines, deleteSession, getActiveSession, getSession, routinesFor, saveSession, sessionsOn, setBodyEntry, startSession } from '@/db/repo'
import { dateKey } from '@/domain/date'
import * as alarm from '@/lib/alarm'
import { BENCH, renderAt, resetDb, seedFinished, SQUAT } from '@/test/fixtures'
import { WorkoutPage } from './WorkoutPage'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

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

test('종목을 더하면 카드가 늘고, 새 종목이 펼쳐지고 앞 종목은 접힌다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  expect(await screen.findByRole('heading', { name: '어느 부위를 할까요?' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^하체/ }))
  await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
  await userEvent.click(await screen.findByRole('button', { name: /^스쿼트 Barbell Squat/ }))
  const squat = await screen.findByRole('region', { name: '스쿼트' })
  expect(within(squat).getByLabelText('1세트 무게')).toBeInTheDocument()
  const bench = screen.getByRole('region', { name: '벤치프레스' })
  expect(within(bench).getByText('1/3세트')).toBeInTheDocument()
  expect(within(bench).queryByLabelText('1세트 무게')).not.toBeInTheDocument()
})

test('종목 추가 화면에서 돌아가기를 누르면 카드 목록으로 온다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  await userEvent.click(await screen.findByRole('button', { name: '돌아가기' }))
  expect(await screen.findByRole('region', { name: '벤치프레스' })).toBeInTheDocument()
})

test('맨 위에 완료 세트와 볼륨(워밍업 제외)이 보이고, 카드 세트 수에도 워밍업은 들어가지 않는다', async () => {
  const s = await startSession(NOW - 25 * 60_000)
  const withItem = await addItem(s.id, BENCH)
  withItem.items[0].sets = [
    { weight: 40, reps: 10, sec: null, km: null, done: true, kind: 'warmup' },
    { weight: 100, reps: 5, sec: null, km: null, done: true },
    { weight: 100, reps: 5, sec: null, km: null, done: false },
  ]
  await saveSession(withItem)
  renderAt(<WorkoutPage />, '/workout')
  const box = await screen.findByLabelText('오늘 요약')
  expect(within(box).getByText('25분')).toBeInTheDocument()
  expect(within(box).getByText('1/2')).toBeInTheDocument()
  expect(within(box).getByText('500kg')).toBeInTheDocument()
  expect(within(await screen.findByRole('region', { name: '벤치프레스' })).getByText('1/2세트')).toBeInTheDocument()
})

test('한 종목의 세트를 다 하면 접히고 다음 종목이 펼쳐진다', async () => {
  const s = await startSession(NOW - 600_000)
  const withItems = await addItem(s.id, BENCH)
  withItems.items[0].sets = withItems.items[0].sets.slice(0, 1)
  await saveSession(withItems)
  await addItem(s.id, SQUAT)
  renderAt(<WorkoutPage />, '/workout')
  const bench = await screen.findByRole('region', { name: '벤치프레스' })
  await userEvent.click(within(bench).getByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(within(bench).queryByLabelText('1세트 무게')).not.toBeInTheDocument())
  expect(within(screen.getByRole('region', { name: '스쿼트' })).getByLabelText('1세트 무게')).toBeInTheDocument()
})

test('메뉴에서 종목을 위아래로 옮기고 지운다. 완료한 세트가 있으면 한 번 묻는다', async () => {
  const s = await startSession(NOW - 600_000)
  await addItem(s.id, BENCH)
  await addItem(s.id, SQUAT)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '스쿼트 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '위로' }))
  await waitFor(async () => expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([SQUAT, BENCH]))
  await waitFor(() => expect(screen.getAllByRole('region').map(r => r.getAttribute('aria-label')).filter(n => n === '스쿼트' || n === '벤치프레스')).toEqual(['스쿼트', '벤치프레스']))

  // 펼쳐 있던 벤치프레스는 순서가 바뀌어도 그대로 펼쳐 있다
  const bench = screen.getByRole('region', { name: '벤치프레스' })
  expect(within(bench).getByRole('button', { name: '벤치프레스 접기' })).toBeInTheDocument()
  await userEvent.click(within(bench).getByRole('button', { name: '1세트 완료' }))
  await userEvent.click(screen.getByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '종목 삭제' }))
  const confirm = await screen.findByRole('dialog', { name: /벤치프레스을\(를\) 지울까요/ })
  await userEvent.click(within(confirm).getByRole('button', { name: '지우기' }))
  await waitFor(async () => expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([SQUAT]))
})

test('완료 세트 없이 끝내면 저장하지 않고 안내한다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await pickBench()
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  expect(await screen.findByText('완료한 세트가 없어 저장하지 않았습니다.')).toBeInTheDocument()
  expect(await db.sessions.count()).toBe(0)
})

test('진행 중인 운동이 있으면 카드 목록을 열고 아직 남은 첫 종목을 펼친다', async () => {
  const s = await startSession(NOW - 600_000)
  await addItem(s.id, BENCH)
  await addItem(s.id, SQUAT)
  renderAt(<WorkoutPage />, '/workout')
  const bench = await screen.findByRole('region', { name: '벤치프레스' })
  expect(within(bench).getByLabelText('1세트 무게')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '스쿼트' })).queryByLabelText('1세트 무게')).not.toBeInTheDocument()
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
  await userEvent.click(await screen.findByRole('button', { name: '스쿼트 펼치기' }))
  const weight = await screen.findByLabelText('1세트 무게')
  await userEvent.clear(weight)
  await userEvent.type(weight, '82.5')
  await userEvent.tab()
  await waitFor(async () => expect((await getSession(s.id))?.items[0].sets[0].weight).toBe(82.5))
  await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
  await userEvent.click(await screen.findByRole('button', { name: '저장하고 달력 보기' }))
  await waitFor(() => expect(where()).toBe('/'))
  const after = await getSession(s.id)
  expect(after?.date).toBe('2026-11-25')
  expect(after?.startedAt).toBe(s.startedAt)
  expect(after?.endedAt).toBe(s.endedAt)
})

test('끝난 운동은 운동 시간을 눌러 분으로 고칠 수 있다', async () => {
  const s = await seedFinished('2026-11-25', [[SQUAT, [[80, 8]]]], 45)
  renderAt(<WorkoutPage />, `/workout?edit=${s.id}`)
  await userEvent.click(await screen.findByRole('button', { name: '운동 시간 45분 고치기' }))
  const box = await screen.findByLabelText('운동 시간 (분)')
  expect(box).toHaveValue(45)
  await userEvent.clear(box)
  await userEvent.type(box, '70')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await getSession(s.id))?.endedAt).toBe(s.startedAt + 70 * 60_000))
  expect(await screen.findByRole('button', { name: '운동 시간 1시간 10분 고치기' })).toBeInTheDocument()
  // 0분이나 빈 값은 저장할 수 없다
  await userEvent.click(screen.getByRole('button', { name: '운동 시간 1시간 10분 고치기' }))
  await userEvent.clear(await screen.findByLabelText('운동 시간 (분)'))
  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled()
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
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  expect(await screen.findByRole('heading', { name: '어느 부위를 할까요?' })).toBeInTheDocument()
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

test('끝난 운동을 고치다 마지막 종목을 지우면 그 날 기록이 지워지고 달력으로 간다', async () => {
  const s = await seedFinished('2026-11-25', [[SQUAT, [[80, 8]]]], 45)
  renderAt(<WorkoutPage />, `/workout?edit=${s.id}`)
  await userEvent.click(await screen.findByRole('button', { name: '스쿼트 메뉴' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '종목 삭제' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: /지울까요/ })).getByRole('button', { name: '지우기' }))
  await waitFor(() => expect(where()).toBe('/'))
  expect(await getSession(s.id)).toBeUndefined()
})

test('오늘 운동을 루틴으로 저장하고, 다음에 부위를 고르면 루틴으로 한 번에 불러온다', async () => {
  const s = await startSession(NOW)
  await addItem(s.id, BENCH)
  await addItem(s.id, 'Dumbbell_Flyes')
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴으로 저장' }))
  const name = await screen.findByLabelText('루틴 이름')
  await waitFor(() => expect(name).toHaveValue('가슴 루틴 1'))
  expect(screen.getByLabelText('루틴 부위')).toHaveValue('chest')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await routinesFor('chest')).map(r => r.exerciseIds)).toEqual([[BENCH, 'Dumbbell_Flyes']]))
})

test('부위를 고르면 그 부위 루틴이 맨 위에 나오고, 누르면 종목이 다 들어간다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH, 'Dumbbell_Flyes'] })
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: [SQUAT] })
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
  await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
  const routines = await screen.findByRole('region', { name: '루틴' })
  expect(within(routines).queryByText('하체 A')).not.toBeInTheDocument()
  await userEvent.click(within(routines).getByRole('button', { name: /가슴 A/ }))
  await screen.findByRole('heading', { name: '벤치프레스' })
  expect(await screen.findByRole('heading', { name: '덤벨 플라이' })).toBeInTheDocument()
  expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([BENCH, 'Dumbbell_Flyes'])
})

test('첫 화면의 루틴 불러오기에서 모든 부위 루틴을 보고 바로 불러온다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH, 'Dumbbell_Flyes'] })
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: [SQUAT] })
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴 불러오기' })
  expect(within(dialog).getByText('하체 A')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: /^가슴 A.*종목/ }))
  // 처음 하는 부위면 준비 스트레칭을 한 번 보여 준다
  await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
  await screen.findByRole('heading', { name: '벤치프레스' })
  expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([BENCH, 'Dumbbell_Flyes'])
})

test('운동 중에도 루틴 불러오기로 다른 루틴을 더한다', async () => {
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: [SQUAT] })
  const s = await startSession(NOW)
  await addItem(s.id, BENCH)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: '루틴 불러오기' })).getByRole('button', { name: /^하체 A.*종목/ }))
  await waitFor(async () => expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([BENCH, SQUAT]))
})

test('루틴이 없으면 루틴 불러오기 버튼이 없다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await screen.findByRole('button', { name: /^가슴/ })
  expect(screen.queryByRole('button', { name: '루틴 불러오기' })).not.toBeInTheDocument()
})

test('운동 중에도 운동 시간을 고치거나 지금부터 다시 잴 수 있다 (계획만 적다가 시작한 경우)', async () => {
  const s = await startSession(NOW - 50 * 60_000)
  await addItem(s.id, BENCH)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '운동 시간 50분 고치기' }))
  const box = await screen.findByLabelText('운동 시간 (분)')
  await userEvent.clear(box)
  await userEvent.type(box, '15')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  await waitFor(async () => expect((await getSession(s.id))?.startedAt).toBe(NOW - 15 * 60_000))
  expect((await getSession(s.id))?.endedAt).toBeNull()
  await userEvent.click(await screen.findByRole('button', { name: '운동 시간 15분 고치기' }))
  await userEvent.click(await screen.findByRole('button', { name: '지금부터 다시 재기' }))
  await waitFor(async () => expect((await getSession(s.id))?.startedAt).toBe(NOW))
  expect(await screen.findByRole('button', { name: '운동 시간 0분 고치기' })).toBeInTheDocument()
})

test('루틴 불러오기 창에서 루틴을 지운다 (한 번 묻는다)', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH] })
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: [SQUAT] })
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴 불러오기' })
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A 지우기' }))
  // 두 번 빨리 누른 것은 지우지 않는다
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A 정말 지우기' }))
  expect((await allRoutines()).length).toBe(2)
  vi.setSystemTime(NOW + 1000)
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A 정말 지우기' }))
  await waitFor(async () => expect((await allRoutines()).map(r => r.name)).toEqual(['하체 A']))
  expect(within(dialog).queryByText('가슴 A')).not.toBeInTheDocument()
  expect(await getActiveSession()).toBeUndefined()
})

test('지우기를 눌렀다가 다른 루틴을 불러오면, 다음에 열 때 지우기가 풀려 있다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH] })
  await addRoutine({ part: 'leg', name: '하체 A', exerciseIds: [SQUAT] })
  const s = await startSession(NOW)
  await addItem(s.id, SQUAT)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  let dialog = await screen.findByRole('dialog', { name: '루틴 불러오기' })
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A 지우기' }))
  await userEvent.click(within(dialog).getByRole('button', { name: /^하체 A.*종목/ }))
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  dialog = await screen.findByRole('dialog', { name: '루틴 불러오기' })
  expect(within(dialog).getByRole('button', { name: '가슴 A 지우기' })).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: '가슴 A 정말 지우기' })).not.toBeInTheDocument()
})

test('자정을 넘겨 지금부터 다시 재면 오늘 운동이 된다 (지워지지 않는다)', async () => {
  const late = new Date(2026, 10, 27, 23, 40).getTime()
  const s = await startSession(late)
  await addItem(s.id, BENCH)
  vi.setSystemTime(new Date(2026, 10, 28, 0, 20).getTime())
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '운동 시간 40분 고치기' }))
  // 오늘 0시 이전으로는 못 간다
  expect(screen.getByText('최대 20분')).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: '지금부터 다시 재기' }))
  await waitFor(async () => expect((await getSession(s.id))?.date).toBe('2026-11-28'))
  expect((await getSession(s.id))?.items).toHaveLength(1)
})

test('끝난 기록은 열고 그대로 저장해도 끝난 시각이 바뀌지 않는다', async () => {
  const s = await seedFinished('2026-11-25', [[SQUAT, [[80, 8]]]], 45)
  await saveSession({ ...s, endedAt: s.startedAt + 45 * 60_000 + 40_000 })
  renderAt(<WorkoutPage />, `/workout?edit=${s.id}`)
  await userEvent.click(await screen.findByRole('button', { name: '운동 시간 45분 고치기' }))
  expect(await screen.findByLabelText('운동 시간 (분)')).toHaveValue(46)
})

test('루틴으로 저장에서 기존 루틴에 덮어쓴다 (한 번 묻는다)', async () => {
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH] })
  const s = await startSession(NOW)
  await addItem(s.id, BENCH)
  await addItem(s.id, 'Dumbbell_Flyes')
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴으로 저장' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴으로 저장' })
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A에 덮어쓰기' }))
  expect((await allRoutines())[0].exerciseIds).toEqual([BENCH])
  vi.setSystemTime(NOW + 1000)
  await userEvent.click(within(dialog).getByRole('button', { name: '가슴 A에 정말 덮어쓰기' }))
  await waitFor(async () => expect((await allRoutines()).map(r => [r.name, r.exerciseIds])).toEqual([['가슴 A', [BENCH, 'Dumbbell_Flyes']]]))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '루틴으로 저장' })).not.toBeInTheDocument())
})

test('어시스트 풀업을 찾아 넣으면 보조 무게 칸이 나오고, 볼륨에는 들어가지 않는다', async () => {
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: /^등/ }))
  const skip = screen.queryByRole('button', { name: '건너뛰기' })
  if (skip) await userEvent.click(skip)
  await userEvent.type(await screen.findByLabelText('종목 검색'), '어시스트')
  await userEvent.click(await screen.findByRole('button', { name: /^어시스트 풀업 Assisted Pull-Up/ }))
  await screen.findByRole('heading', { name: '어시스트 풀업' })
  expect(screen.getByText('보조 (kg)')).toBeInTheDocument()
  const assist = screen.getByLabelText('1세트 보조 무게')
  await userEvent.clear(assist)
  await userEvent.type(assist, '25')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].weight).toBe(25))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(within(screen.getByLabelText('오늘 요약')).getByText('0kg')).toBeInTheDocument())
})

test('몸무게를 적어 두면 어시스트 풀업은 체중 − 보조를 실제 무게로 보여 주고 볼륨에 넣는다', async () => {
  await setBodyEntry('weight', dateKey(NOW), 72)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: /^등/ }))
  const skip = screen.queryByRole('button', { name: '건너뛰기' })
  if (skip) await userEvent.click(skip)
  await userEvent.type(await screen.findByLabelText('종목 검색'), '어시스트')
  await userEvent.click(await screen.findByRole('button', { name: /^어시스트 풀업 Assisted Pull-Up/ }))
  const assist = await screen.findByLabelText('1세트 보조 무게')
  await userEvent.clear(assist)
  await userEvent.type(assist, '20')
  await userEvent.tab()
  await waitFor(() => expect(screen.getByLabelText('실제 무게')).toHaveTextContent('체중 72kg − 보조 = 실제 52 · 72 · 72kg'))
  await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(within(screen.getByLabelText('오늘 요약')).getByText('520kg')).toBeInTheDocument())
})

test('lb로 적기를 켜면 100을 적어도 45.36kg으로 보이고, 고칠 때는 lb로 나온다. 끄고도 100lb처럼 적으면 바꿔 준다', async () => {
  const s = await startSession(NOW)
  await addItem(s.id, 'Barbell_Bench_Press_-_Medium_Grip')
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: 'lb로 적기' }))
  const w = await screen.findByLabelText('1세트 무게')
  await userEvent.clear(w)
  await userEvent.type(w, '100')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].weight).toBe(45.36))
  expect(w).toHaveValue('45.36')
  await userEvent.click(w)
  expect(w).toHaveValue('100')
  await userEvent.tab()

  await userEvent.click(screen.getByRole('button', { name: 'kg로 적기' }))
  const w2 = screen.getByLabelText('2세트 무게')
  await userEvent.clear(w2)
  await userEvent.type(w2, '45lb')
  await userEvent.tab()
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[1].weight).toBe(20.41))
})

test('슈퍼세트: 두 종목을 묶으면 A1 세트 뒤에 쉬지 않고 A2로, A2 세트 뒤에 쉬고 A1로 돌아온다', async () => {
  const s = await startSession(NOW)
  await addItem(s.id, 'Barbell_Bench_Press_-_Medium_Grip')
  await addItem(s.id, 'Dumbbell_Flyes')
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(await screen.findByRole('button', { name: '아래 종목과 슈퍼세트로 묶기' }))
  const bench = await screen.findByRole('region', { name: '벤치프레스' })
  const fly = screen.getByRole('region', { name: '덤벨 플라이' })
  expect(await within(bench).findByLabelText('슈퍼세트 A1')).toBeInTheDocument()
  expect(within(fly).getByLabelText('슈퍼세트 A2')).toBeInTheDocument()

  await userEvent.click(within(bench).getByRole('button', { name: '1세트 완료' }))
  await waitFor(() => expect(within(fly).getByRole('button', { name: '덤벨 플라이 접기' })).toBeInTheDocument())
  expect(screen.queryByText('휴식 중')).not.toBeInTheDocument()

  await userEvent.click(within(fly).getByRole('button', { name: '1세트 완료' }))
  await screen.findByText('휴식 중')
  await waitFor(() => expect(within(bench).getByRole('button', { name: '벤치프레스 접기' })).toBeInTheDocument())

  await userEvent.click(within(bench).getByRole('button', { name: '벤치프레스 메뉴' }))
  await userEvent.click(await screen.findByRole('button', { name: '슈퍼세트 풀기 (A 묶음)' }))
  await waitFor(() => expect(within(bench).queryByLabelText('슈퍼세트 A1')).not.toBeInTheDocument())
  expect((await getActiveSession())?.items.every(it => it.superset === undefined)).toBe(true)
})

test('RM 표: 지난번 55kg × 8회를 기준으로 1~15RM을 보여 주고, 12RM을 남은 세트에 넣는다', async () => {
  const past = await startSession(NOW - 3 * 86_400_000)
  const withPast = await addItem(past.id, BENCH)
  withPast.items[0].sets = [
    { weight: 30, reps: 10, sec: null, km: null, done: true, kind: 'warmup' },
    { weight: 55, reps: 8, sec: null, km: null, done: true },
    { weight: 50, reps: 8, sec: null, km: null, done: true },
  ]
  await saveSession({ ...withPast, endedAt: NOW - 3 * 86_400_000 + 3_600_000 })
  const s = await startSession(NOW)
  await addItem(s.id, BENCH)
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: 'RM 표 (1~15RM)' }))
  const dialog = await screen.findByRole('dialog', { name: '벤치프레스 RM 표' })
  expect(await within(dialog).findByText(/55kg × 8회/)).toBeInTheDocument()
  expect(within(dialog).getByText('69kg')).toBeInTheDocument()
  const row12 = within(dialog).getByText('12RM').closest('tr')!
  expect(within(row12).getByText('47.5kg')).toBeInTheDocument()
  expect(within(dialog).getAllByText(/^\d+RM$/)).toHaveLength(15)

  // 직접 바꿔 보기: 100kg × 5회
  await userEvent.clear(within(dialog).getByLabelText('기준 무게'))
  await userEvent.type(within(dialog).getByLabelText('기준 무게'), '100')
  await userEvent.clear(within(dialog).getByLabelText('기준 횟수'))
  await userEvent.type(within(dialog).getByLabelText('기준 횟수'), '5')
  expect(within(dialog).getByText('114.5kg')).toBeInTheDocument()

  await userEvent.click(within(dialog).getByRole('button', { name: /^12RM .*남은 세트에 넣기/ }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => [x.weight, x.reps])).toEqual([[80, 12], [80, 12]]))
})

test('세트 옆 추천 무게: 횟수를 바꾸면 그 횟수에 맞는 무게를 알려 주고, 넣기로 바꾼다', async () => {
  const past = await startSession(NOW - 3 * 86_400_000)
  const withPast = await addItem(past.id, BENCH)
  withPast.items[0].sets = [{ weight: 55, reps: 8, sec: null, km: null, done: true }]
  await saveSession({ ...withPast, endedAt: NOW - 3 * 86_400_000 + 3_600_000 })
  const s = await startSession(NOW)
  const today = await addItem(s.id, BENCH)
  today.items[0].sets = [
    { weight: 55, reps: 8, sec: null, km: null, done: false },
    { weight: 55, reps: 8, sec: null, km: null, done: false },
  ]
  await saveSession(today)
  renderAt(<WorkoutPage />, '/workout')
  const card = await screen.findByRole('region', { name: '벤치프레스' })
  // 지난 기록과 같으면 알릴 것이 없다
  await within(card).findByLabelText('1세트 횟수')
  expect(within(card).queryByLabelText(/추천 무게$/)).not.toBeInTheDocument()

  const reps = within(card).getByLabelText('2세트 횟수')
  await userEvent.clear(reps)
  await userEvent.type(reps, '12')
  await userEvent.tab()
  const hint = await within(card).findByLabelText('2세트 추천 무게')
  expect(hint).toHaveTextContent('12회면 47.5kg')
  expect(hint).toHaveTextContent('최고 55×8 기준')
  await userEvent.click(within(hint).getByRole('button', { name: '넣기' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[1]).toMatchObject({ weight: 47.5, reps: 12 }))
  await waitFor(() => expect(within(card).queryByLabelText('2세트 추천 무게')).not.toBeInTheDocument())
})

test('RIR: 세트 번호를 눌러 더 할 수 있었던 횟수를 적으면 버튼에 R2로 보이고 저장된다', async () => {
  const s = await startSession(NOW)
  await addItem(s.id, BENCH)
  renderAt(<WorkoutPage />, '/workout')
  const card = await screen.findByRole('region', { name: '벤치프레스' })
  await userEvent.click(await within(card).findByRole('button', { name: '1세트 종류: 일반' }))
  const dialog = await screen.findByRole('dialog', { name: '1세트 종류' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'RIR 2' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].rir).toBe(2))
  expect(within(card).getByRole('button', { name: '1세트 종류: 일반' })).toHaveTextContent('R2')
  await userEvent.click(within(card).getByRole('button', { name: '1세트 종류: 일반' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: '1세트 종류' })).getByRole('button', { name: 'RIR 지우기' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets[0].rir).toBeUndefined())
})

test('횟수 범위: 8~12회로 정하고 지난번 모든 세트가 12회를 채웠으면 다음에 +2.5kg, 8회로 깔고 되돌릴 수 있다', async () => {
  const s0 = await startSession(NOW)
  await addItem(s0.id, 'Dumbbell_Flyes')
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '횟수 범위 정하기 (자동 증량)' }))
  const dialog = await screen.findByRole('dialog', { name: '덤벨 플라이 횟수 범위' })
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await screen.findByRole('button', { name: '횟수 범위 8~12회 · 다 채우면 +2.5kg' })).toBeInTheDocument()
  await deleteSession(s0.id)

  const past = await startSession(NOW - 3 * 86_400_000)
  const withPast = await addItem(past.id, 'Dumbbell_Flyes')
  withPast.items[0].sets = [
    { weight: 14, reps: 12, sec: null, km: null, done: true },
    { weight: 14, reps: 12, sec: null, km: null, done: true },
  ]
  await saveSession({ ...withPast, endedAt: NOW - 3 * 86_400_000 + 3_600_000 })
  const s = await startSession(NOW)
  const added = await addItem(s.id, 'Dumbbell_Flyes')
  expect(added.items[0].sets.map(x => [x.weight, x.reps])).toEqual([[16.5, 8], [16.5, 8]])
  expect(added.items[0].progressed).toEqual({ from: 14, to: 16.5 })
  const status = await screen.findByText(/14 → 16.5kg/)
  await userEvent.click(within(status.closest('[role=status]') as HTMLElement).getByRole('button', { name: '되돌리기' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => x.weight)).toEqual([14, 14]))
  expect((await getActiveSession())?.items[0].progressed).toBeUndefined()
})

describe('오늘 컨디션', () => {
  test('숫자를 적으면 다음 칸으로 넘어가고, 버튼으로 HRV·몸 느낌을 고르면 판정과 추천이 나온다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /오늘 컨디션 적기/ }))
    const dialog = await screen.findByRole('dialog', { name: '오늘 컨디션' })
    expect(within(dialog).getByLabelText('수면 점수')).toHaveFocus()
    await userEvent.keyboard('55')
    expect(within(dialog).getByLabelText('바디 배터리')).toHaveFocus()
    await userEvent.keyboard('62')
    expect(within(dialog).getByLabelText('준비 상태')).toHaveFocus()
    await userEvent.keyboard('48')
    await userEvent.click(within(dialog).getByRole('radio', { name: '불균형' }))
    await userEvent.click(within(dialog).getByRole('radio', { name: '3 보통' }))
    expect(within(dialog).getByText(/회복 우선/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
    const card = await screen.findByRole('button', { name: '오늘 컨디션 고치기' })
    expect(card).toHaveTextContent('컨디션 낮음')
    expect(card).toHaveTextContent('준비 상태 48 (낮음) · 수면 점수 55 (낮음)')
    expect((await listConditions())[0]).toEqual({ date: dateKey(NOW), sleep: 55, battery: 62, readiness: 48, hrv: 'unbalanced', feel: 3 })
  })

  test('100을 넘는 값은 받지 않는다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /오늘 컨디션 적기/ }))
    await userEvent.keyboard('101')
    await userEvent.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('수면 점수는 0~100 사이')
  })

  test('컨디션이 낮은 날은 횟수 범위 자동 증량을 보류하고, 「그래도 올리기」로 올릴 수 있다', async () => {
    await saveCondition({ date: dateKey(NOW), sleep: 50, battery: 30, readiness: null, hrv: null, feel: null })
    await db.exercises.update('Dumbbell_Flyes', { repRange: { min: 8, max: 12 } })
    const past = await startSession(NOW - 3 * 86_400_000)
    const withPast = await addItem(past.id, 'Dumbbell_Flyes')
    withPast.items[0].sets = [
      { weight: 14, reps: 12, sec: null, km: null, done: true },
      { weight: 14, reps: 12, sec: null, km: null, done: true },
    ]
    await saveSession({ ...withPast, endedAt: NOW - 3 * 86_400_000 + 3_600_000 })
    const s = await startSession(NOW)
    const added = await addItem(s.id, 'Dumbbell_Flyes')
    expect(added.items[0].sets.map(x => [x.weight, x.reps])).toEqual([[14, 12], [14, 12]])
    expect(added.items[0].progressed).toEqual({ from: 14, to: 16.5, held: true })
    renderAt(<WorkoutPage />, '/workout')
    const status = await screen.findByText(/오늘 컨디션이 낮아/)
    await userEvent.click(within(status.closest('[role=status]') as HTMLElement).getByRole('button', { name: '그래도 올리기' }))
    await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => [x.weight, x.reps])).toEqual([[16.5, 8], [16.5, 8]]))
    expect((await getActiveSession())?.items[0].progressed).toEqual({ from: 14, to: 16.5 })
  })
})

test('루틴에 저장한 세트 수(3세트)가 지난번 기록(5세트)보다 먼저이고, 세트가 없는 예전 루틴 종목은 「지난 기록」으로 보인다', async () => {
  const set = (weight: number, reps: number) => ({ weight, reps, sec: null, km: null, done: true })
  const past = await startSession(NOW - 7 * 86_400_000)
  const withPast = await addItem(past.id, BENCH)
  withPast.items[0].sets = [set(60, 8), set(60, 8), set(60, 8), set(60, 8), set(60, 8)]
  await saveSession({ ...withPast, endedAt: NOW - 7 * 86_400_000 + 3_600_000 })
  await addRoutine({ part: 'chest', name: '가슴 B', exerciseIds: [BENCH, 'Dumbbell_Flyes'], sets: { [BENCH]: [set(70, 6), set(70, 6), set(70, 6)] } })
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '루틴 불러오기' }))
  const dialog = await screen.findByRole('dialog', { name: '루틴 불러오기' })
  expect(within(dialog).getByText('2종목 · 벤치프레스 3세트 · 덤벨 플라이 (지난 기록)')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: /^가슴 B.*종목/ }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => [x.weight, x.reps, x.done])).toEqual([[70, 6, false], [70, 6, false], [70, 6, false]]))
})

test('세트 순서: 세트 번호를 눌러 위·아래로 옮기고, 창은 옮긴 세트를 따라간다', async () => {
  const s = await startSession(NOW)
  const added = await addItem(s.id, BENCH)
  const set = (weight: number) => ({ weight, reps: 5, sec: null, km: null, done: false })
  await saveSession({ ...added, items: [{ ...added.items[0], sets: [set(60), set(70), set(80)] }] })
  renderAt(<WorkoutPage />, '/workout')
  const card = await screen.findByRole('region', { name: '벤치프레스' })
  await userEvent.click(await within(card).findByRole('button', { name: '1세트 종류: 일반' }))
  const dialog = await screen.findByRole('dialog', { name: '1세트 종류' })
  expect(within(dialog).getByRole('button', { name: '1세트 위로' })).toBeDisabled()
  await userEvent.click(within(dialog).getByRole('button', { name: '1세트 아래로' }))
  const moved = await screen.findByRole('dialog', { name: '2세트 종류' })
  await userEvent.click(within(moved).getByRole('button', { name: '2세트 아래로' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => x.weight)).toEqual([70, 80, 60]))
  const last = await screen.findByRole('dialog', { name: '3세트 종류' })
  expect(within(last).getByRole('button', { name: '3세트 아래로' })).toBeDisabled()
  await userEvent.click(within(last).getByRole('button', { name: '3세트 위로' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => x.weight)).toEqual([70, 60, 80]))
})

test('쉬는 중에 세트 순서를 바꾸면 휴식 타이머가 그 세트를 따라가고 남은 시간은 그대로다', async () => {
  const s = await startSession(NOW)
  const added = await addItem(s.id, BENCH)
  const set = (weight: number, restSec: number) => ({ weight, reps: 5, sec: null, km: null, done: false, restSec })
  await saveSession({ ...added, items: [{ ...added.items[0], sets: [set(60, 200), set(70, 30)] }] })
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '1세트 완료' }))
  const source = () => JSON.parse(sessionStorage.getItem('restSource') ?? 'null')
  await waitFor(() => expect(source()).toEqual({ item: 0, index: 0, sec: 200 }))
  const endAt = sessionStorage.getItem('restEndAt')
  await userEvent.click(screen.getByRole('button', { name: '1세트 종류: 일반' }))
  await userEvent.click(await screen.findByRole('button', { name: '1세트 아래로' }))
  await waitFor(async () => expect((await getActiveSession())?.items[0].sets.map(x => x.weight)).toEqual([70, 60]))
  await screen.findByRole('dialog', { name: '2세트 종류' })
  expect(source()).toEqual({ item: 0, index: 1, sec: 200 })
  expect(sessionStorage.getItem('restEndAt')).toBe(endAt)
})
