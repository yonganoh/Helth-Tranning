import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { BENCH, renderAt, resetDb, ROW, seedFinished } from '@/test/fixtures'
import { ExerciseInfo } from './ExerciseInfo'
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
  expect(screen.getByRole('button', { name: /유산소.*기록 없음/ })).toBeInTheDocument()
})

test('부위 버튼을 누르면 그 부위를 알려 준다', async () => {
  const onPick = vi.fn()
  renderAt(<PartPicker onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /가슴/ }))
  expect(onPick).toHaveBeenCalledWith('chest')
})

test('종목 창은 그 부위 종목을 지난 기록과 함께 보여 준다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  const item = await screen.findByRole('button', { name: /^벤치프레스 Barbell Bench Press - Medium.*지난번 60kg × 10/ })
  expect(item).toBeInTheDocument()
  expect(screen.queryByText('바벨로우')).not.toBeInTheDocument()
})

test('검색은 영어 이름으로도 찾는다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), 'bent over barbell')
  expect(await screen.findByRole('button', { name: /^바벨로우 Bent Over Barbell Row/ })).toBeInTheDocument()
})

test('한글로 검색하면 다른 부위 종목도 나온다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), '케틀벨')
  await waitFor(() => expect(screen.getAllByRole('button', { name: /케틀벨.*(처음|지난번)/ }).length).toBeGreaterThan(10))
})

test('창 제목에 그 부위 종목 수가 보인다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  expect(await screen.findByText(/가슴 종목 \d+개/)).toBeInTheDocument()
})

test('검색어로 새 종목을 바로 추가해 고른다', async () => {
  const onPick = vi.fn()
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={onPick} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), '머신 플라이')
  await userEvent.click(await screen.findByRole('button', { name: '"머신 플라이" 새 종목으로 추가 (무게 × 횟수)' }))
  const added = await db.exercises.filter(e => e.name === '머신 플라이').first()
  expect(added).toMatchObject({ part: 'chest', mode: 'weight_reps', custom: true })
  expect(onPick).toHaveBeenCalledWith(added?.id)
})

test('횟수만 기록하는 새 종목으로도 추가할 수 있다', async () => {
  renderAt(<ExerciseSheet part="core" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), '드래곤 플래그')
  await userEvent.click(await screen.findByRole('button', { name: '"드래곤 플래그" 새 종목으로 추가 (횟수만)' }))
  expect(await db.exercises.filter(e => e.name === '드래곤 플래그').first()).toMatchObject({ part: 'core', mode: 'reps' })
})

test('종목 옆 버튼으로 자세와 쓰는 근육을 본다', async () => {
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 자세 보기' }))
  expect(await screen.findByRole('img', { name: '벤치프레스 자세 1' })).toHaveAttribute(
    'src', expect.stringContaining('Barbell_Bench_Press_-_Medium_Grip/0.jpg'))
  expect(screen.getByRole('img', { name: '벤치프레스 자세 2' })).toBeInTheDocument()
})

test('상세 화면은 주로 쓰는 근육과 보조 근육을 한글로 보여 준다', async () => {
  renderAt(<ExerciseInfo exerciseId={BENCH} onClose={() => {}} />)
  expect(await screen.findByText('주로 쓰는 근육')).toBeInTheDocument()
  expect(screen.getByText('가슴')).toBeInTheDocument()
  expect(screen.getByText('어깨, 삼두')).toBeInTheDocument()
})

test('사진을 못 받으면 이유를 알려 준다', async () => {
  renderAt(<ExerciseInfo exerciseId={BENCH} onClose={() => {}} />)
  const first = await screen.findByRole('img', { name: '벤치프레스 자세 1' })
  expect(first).toHaveAttribute('src', expect.stringContaining('raw.githubusercontent.com'))
  fireEvent.error(first)
  const second = await screen.findByRole('img', { name: '벤치프레스 자세 1' })
  expect(second).toHaveAttribute('src', expect.stringContaining('cdn.jsdelivr.net'))
  fireEvent.error(second)
  expect(await screen.findByText('사진을 불러오지 못했습니다. 인터넷 연결을 확인하세요.')).toBeInTheDocument()
})

test('직접 만든 종목은 사진이 없다고 알려 준다', async () => {
  await db.exercises.add({
    id: 'custom-x', name: '내 운동', nameEn: null, part: 'arm', mode: 'reps', restSec: null, featured: true, favorite: false,
    hidden: false, custom: true, lastUsedAt: null, primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
  })
  renderAt(<ExerciseInfo exerciseId="custom-x" onClose={() => {}} />)
  expect(await screen.findByText(/^이 종목은 자세 사진과 근육 정보가 없습니다\./)).toBeInTheDocument()
})

test('사진이 없는 종목은 다른 종목의 사진을 골라 넣고, 다시 뺄 수 있다', async () => {
  await db.exercises.add({
    id: 'custom-x', name: '내 운동', nameEn: null, part: 'arm', mode: 'reps', restSec: null, featured: true, favorite: false,
    hidden: false, custom: true, lastUsedAt: null, primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
  })
  renderAt(<ExerciseInfo exerciseId="custom-x" onClose={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: '사진 고르기' }))
  await userEvent.type(screen.getByRole('searchbox', { name: '사진을 가져올 종목 검색' }), '푸시업')
  await userEvent.click(await screen.findByRole('button', { name: '푸시업' }))
  expect(await screen.findByText(/비슷한 종목 「푸시업」의 사진입니다/)).toBeInTheDocument()
  expect(screen.getByRole('img', { name: '내 운동 자세 1' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '사진 빼기' }))
  await waitFor(async () => expect(await db.exercises.get('custom-x')).toMatchObject({ images: [], imageFrom: 'none' }))
})

test('종목을 누르면 그 종목을 알려 준다', async () => {
  const onPick = vi.fn()
  renderAt(<ExerciseSheet part="chest" open onOpenChange={() => {}} onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /^벤치프레스 Barbell Bench Press - Medium/ }))
  expect(onPick).toHaveBeenCalledWith(BENCH)
})

test('유산소 버튼을 누르면 유산소 종목 4개가 나온다', async () => {
  const onPick = vi.fn()
  renderAt(<PartPicker onPick={onPick} />)
  await userEvent.click(await screen.findByRole('button', { name: /유산소/ }))
  expect(onPick).toHaveBeenCalledWith('cardio')
  renderAt(<ExerciseSheet part="cardio" open onOpenChange={() => {}} onPick={() => {}} />)
  expect(await screen.findByText('유산소 종목 4개')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^러닝머신 Treadmill/ })).toBeInTheDocument()
})

test('유산소 창에서 새 종목은 시간·거리 방식으로 추가된다', async () => {
  renderAt(<ExerciseSheet part="cardio" open onOpenChange={() => {}} onPick={() => {}} />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '종목 검색' }), '로잉머신')
  await userEvent.click(await screen.findByRole('button', { name: '"로잉머신" 새 종목으로 추가 (시간·거리)' }))
  expect(await db.exercises.filter(e => e.name === '로잉머신').first()).toMatchObject({ part: 'cardio', mode: 'time_distance' })
})

test('종목 상세에서 유튜브 영상 찾기로 갈 수 있다', async () => {
  renderAt(<ExerciseInfo exerciseId={BENCH} onClose={() => {}} />)
  const link = await screen.findByRole('link', { name: '영상 찾기 (유튜브)' })
  expect(decodeURIComponent(link.getAttribute('href')!)).toContain('Barbell Bench Press')
})

test('종목 상세에서 그 종목의 추세로 갈 수 있다', async () => {
  renderAt(<ExerciseInfo exerciseId={BENCH} onClose={() => {}} />)
  expect(await screen.findByRole('link', { name: '추세 보기' })).toHaveAttribute('href', `/stats?ex=${encodeURIComponent(BENCH)}`)
})
