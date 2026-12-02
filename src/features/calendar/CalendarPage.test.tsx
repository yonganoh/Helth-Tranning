import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { addMeal, addMealItem } from '@/db/diet'
import { startSession, sessionsOn, updateExercise } from '@/db/repo'
import { CRUNCH, renderAt, resetDb, ROW, seedFinished, SQUAT } from '@/test/fixtures'
import { CalendarPage } from './CalendarPage'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
  await seedFinished('2026-11-27', [[SQUAT, [[80, 8], [80, 8]]]], 52)
  await seedFinished('2026-11-25', [[ROW, [[50, 10]]], [CRUNCH, [[null, 20]]]], 40)
})
afterEach(() => vi.useRealTimers())

test('오늘이 있는 달을 보여 준다', async () => {
  renderAt(<CalendarPage />)
  expect(await screen.findByRole('heading', { name: '2026년 11월' })).toBeInTheDocument()
})

test('운동한 날에 부위 점이 찍힌다', async () => {
  renderAt(<CalendarPage />)
  const day = await screen.findByRole('button', { name: '11월 25일' })
  await waitFor(() => expect(day.querySelectorAll('[data-part]')).toHaveLength(2))
  expect(screen.getByRole('button', { name: '11월 26일' }).querySelectorAll('[data-part]')).toHaveLength(0)
})

test('날짜를 누르면 요약이 뜬다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 27일' }))
  expect(await screen.findByText('스쿼트')).toBeInTheDocument()
  expect(screen.getByText(/최고 80kg × 8/)).toBeInTheDocument()
  expect(screen.getByText('52분')).toBeInTheDocument()
})

test('기록 없는 날은 안내 문구를 보여 준다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 26일' }))
  expect(await screen.findByText('기록이 없는 날입니다.')).toBeInTheDocument()
})

test('운동이 없으면 시작 버튼, 진행 중이면 이어서 하기 버튼이다', async () => {
  const first = renderAt(<CalendarPage />)
  expect(await screen.findByRole('link', { name: '오늘 운동 시작' })).toBeInTheDocument()
  first.unmount()
  await startSession(Date.now())
  renderAt(<CalendarPage />)
  expect(await screen.findByRole('link', { name: '운동 이어서 하기' })).toBeInTheDocument()
})

test('숨긴 종목도 과거 요약에는 이름이 보인다', async () => {
  await updateExercise(SQUAT, { hidden: true, name: '백 스쿼트' })
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 27일' }))
  expect(await screen.findByText('백 스쿼트')).toBeInTheDocument()
})

test('다음 달로 넘기면 그 달을 보여 준다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '다음 달' }))
  expect(screen.getByRole('heading', { name: '2026년 12월' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '12월 25일' })).toBeInTheDocument()
})

test('운동을 지우려면 확인을 거친다', async () => {
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 27일' }))
  await userEvent.click(await screen.findByRole('button', { name: '삭제' }))
  const dialog = await screen.findByRole('dialog')
  expect(await sessionsOn('2026-11-27')).toHaveLength(1)
  await userEvent.click(within(dialog).getByRole('button', { name: '삭제' }))
  expect(await screen.findByText('기록이 없는 날입니다.')).toBeInTheDocument()
  expect(await sessionsOn('2026-11-27')).toHaveLength(0)
})

test('스트레칭을 한 날은 ◆ 표시가 붙고 요약에 전·후 개수가 나온다', async () => {
  const [s] = await sessionsOn('2026-11-27')
  await db.sessions.update(s.id, { stretchPre: ['a'], stretchPost: ['b', 'c'] })
  renderAt(<CalendarPage />)
  const day = await screen.findByRole('button', { name: '11월 27일' })
  await waitFor(() => expect(day.querySelector('[data-stretch]')).not.toBeNull())
  expect(screen.getByRole('button', { name: '11월 25일' }).querySelector('[data-stretch]')).toBeNull()
  await userEvent.click(day)
  expect(await screen.findByText('스트레칭 전 1개 · 후 2개')).toBeInTheDocument()
})

test('백업한 지 30일이 넘었거나 한 번도 안 했으면 달력에서 알려 준다', async () => {
  renderAt(<CalendarPage />)
  expect(await screen.findByRole('link', { name: /아직 백업한 적이 없습니다/ })).toHaveAttribute('href', '/settings')
})

test('최근에 백업했으면 알림이 없다', async () => {
  await db.kv.put({ key: 'lastBackupAt', value: Date.now() - 5 * 86_400_000 })
  renderAt(<CalendarPage />)
  await screen.findByRole('button', { name: '11월 27일' })
  await waitFor(() => expect(screen.queryByRole('link', { name: /백업/ })).not.toBeInTheDocument())
})

test('오래됐으면 며칠 됐는지 알려 준다', async () => {
  await db.kv.put({ key: 'lastBackupAt', value: Date.now() - 40 * 86_400_000 })
  renderAt(<CalendarPage />)
  expect(await screen.findByRole('link', { name: /마지막 백업이 40일 전입니다/ })).toBeInTheDocument()
})

test('드라이브에 올리지 못한 기록이 있으면 달력에서 알려 준다', async () => {
  await db.kv.put({ key: 'lastBackupAt', value: Date.now() })
  await db.kv.put({ key: 'drive', value: { clientId: 'abc', connected: true, fileId: 'f', lastAt: 1, pending: true, error: 'x' } })
  renderAt(<CalendarPage />)
  expect(await screen.findByRole('link', { name: /구글 드라이브에 올리지 못한 기록이 있습니다/ })).toHaveAttribute('href', '/settings')
})

test('식단을 기록한 날은 요약에 칼로리와 끼니 수가 나오고, 누르면 그날 식단으로 간다', async () => {
  const m = await addMeal('2026-11-26', 640)
  await addMealItem(m.id, { foodId: 'R1', name: '닭', unit: 'g', amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } })
  await addMeal('2026-11-26', 900)
  renderAt(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 26일' }))
  const link = await screen.findByRole('link', { name: '식단 159kcal · 끼니 2' })
  expect(link).toHaveAttribute('href', '/diet?date=2026-11-26')
  expect(screen.getByText('기록이 없는 날입니다.')).toBeInTheDocument()
})

describe('날짜를 두 번 눌러 기록 추가', () => {
  test('같은 날짜를 빠르게 두 번 누르면 그날 무엇을 추가할지 고르는 창이 뜬다', async () => {
    renderAt(<CalendarPage />)
    const day = await screen.findByRole('button', { name: '11월 27일' })
    await userEvent.click(day)
    await userEvent.click(day)
    const dialog = await screen.findByRole('dialog', { name: '11월 27일 기록 추가' })
    expect(within(dialog).getByRole('link', { name: '운동 기록' })).toHaveAttribute('href', '/workout?date=2026-11-27')
    expect(within(dialog).getByRole('link', { name: '식단' })).toHaveAttribute('href', '/diet?date=2026-11-27')
    expect(within(dialog).getByRole('link', { name: '신체 기록' })).toHaveAttribute('href', '/body?add=2026-11-27')
  })

  test('오늘은 운동이 지금 하는 운동으로 간다', async () => {
    renderAt(<CalendarPage />)
    await userEvent.click(await screen.findByRole('button', { name: '11월 28일' }))
    const dialog = await screen.findByRole('dialog', { name: '11월 28일 기록 추가' })
    expect(within(dialog).getByRole('link', { name: '운동 기록' })).toHaveAttribute('href', '/workout')
    expect(within(dialog).getByRole('link', { name: '식단' })).toHaveAttribute('href', '/diet?date=2026-11-28')
  })

  test('간격이 길어도, 선택된 날짜를 한 번 더 누르면 창이 뜬다', async () => {
    renderAt(<CalendarPage />)
    const day = await screen.findByRole('button', { name: '11월 27일' })
    await userEvent.click(day)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    vi.setSystemTime(Date.now() + 5000)
    await userEvent.click(day)
    expect(await screen.findByRole('dialog', { name: '11월 27일 기록 추가' })).toBeInTheDocument()
  })

  test('처음 열었을 때 선택돼 있는 오늘은 한 번만 눌러도 창이 뜬다', async () => {
    renderAt(<CalendarPage />)
    await userEvent.click(await screen.findByRole('button', { name: '11월 28일' }))
    expect(await screen.findByRole('dialog', { name: '11월 28일 기록 추가' })).toBeInTheDocument()
  })

  test('다른 날짜를 이어서 누르면 창이 뜨지 않는다', async () => {
    renderAt(<CalendarPage />)
    await userEvent.click(await screen.findByRole('button', { name: '11월 27일' }))
    await userEvent.click(screen.getByRole('button', { name: '11월 26일' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('날짜 요약의 「기록 추가」 버튼으로도 같은 창을 연다', async () => {
    renderAt(<CalendarPage />)
    await userEvent.click(await screen.findByRole('button', { name: '11월 25일' }))
    await userEvent.click(await screen.findByRole('button', { name: '이 날 기록 추가' }))
    expect(await screen.findByRole('dialog', { name: '11월 25일 기록 추가' })).toBeInTheDocument()
  })

  test('아직 오지 않은 날은 기록 대신 계획을 고른다', async () => {
    renderAt(<CalendarPage />)
    const day = await screen.findByRole('button', { name: '11월 29일' })
    await userEvent.click(day)
    expect(screen.getByText('아직 오지 않은 날입니다.')).toBeInTheDocument()
    await userEvent.click(day)
    expect(await screen.findByRole('dialog', { name: '11월 29일 계획' })).toBeInTheDocument()
  })
})
