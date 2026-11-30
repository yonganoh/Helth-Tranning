import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BENCH, renderAt, resetDb, ROW, seedFinished } from '@/test/fixtures'
import { ExerciseSheet } from './ExerciseSheet'
import { PartPicker } from './PartPicker'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
  await seedFinished('2026-11-25', [[ROW, [[50, 10]]]])
  await seedFinished('2026-11-20', [[BENCH, [[60, 10], [62.5, 8]]]])
})
afterEach(() => vi.useRealTimers())

test('부위 버튼 6개가 최근 한 날과 함께 보인다', async () => {
  renderAt(<PartPicker onPick={() => {}} />)
  expect(await screen.findByRole('button', { name: /등.*3일 전/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /가슴.*8일 전/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /하체.*기록 없음/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /유산소/ })).not.toBeInTheDocument()
})

test('부위 버튼을 누르면 그 부위를 알려 준다', async () => {
  const onPick = vi.fn()
  renderAt(<PartPicker onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /가슴/ }))
  expect(onPick).toHaveBeenCalledWith('chest')
})

test('종목 창은 그 부위 종목을 지난 기록과 함께 보여 준다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  const item = await screen.findByRole('button', { name: /^벤치프레스.*지난번 60kg × 10/ })
  expect(item).toBeInTheDocument()
  expect(screen.queryByText('바벨로우')).not.toBeInTheDocument()
})

test('검색은 영어 이름으로도 찾는다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), 'bent over barbell')
  expect(await screen.findByRole('button', { name: /바벨로우/ })).toBeInTheDocument()
})

test('검색 결과가 없으면 알려 준다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), 'zzzz')
  expect(await screen.findByText('찾는 종목이 없습니다. 설정에서 직접 추가할 수 있습니다.')).toBeInTheDocument()
})

test('종목을 누르면 그 종목을 알려 준다', async () => {
  const onPick = vi.fn()
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /^벤치프레스/ }))
  expect(onPick).toHaveBeenCalledWith(BENCH)
})
