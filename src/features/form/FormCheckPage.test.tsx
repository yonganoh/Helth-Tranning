import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt, resetDb } from '@/test/fixtures'
import { film, mix } from '@/test/poseFixtures'
import { FormCheckPage } from './FormCheckPage'

const squatFrames = film(3, k => ({ knee: mix(176, 85, k), lean: 0, balance: true, shoulderAngle: 40, elbow: 40 }), 1.6, 1.0)
const shallowFrames = film(2, k => ({ knee: mix(176, 125, k), lean: 0, balance: true, shoulderAngle: 40, elbow: 40 }), 0.4, 0.6)
let next = squatFrames

vi.mock('./poseRunner', () => ({
  MAX_SEC: 60,
  createDetector: vi.fn(async () => ({ detect: () => null, close: () => {} })),
  readFrames: vi.fn(async (_v: unknown, _d: unknown, opts: { onProgress?: (r: number) => void }) => {
    opts.onProgress?.(1)
    return next
  }),
}))

beforeEach(async () => {
  await resetDb()
  localStorage.clear()
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
  next = squatFrames
})

async function analyze() {
  await userEvent.upload(screen.getByLabelText('앨범에서 고르기'), new File(['x'], 'squat.mp4', { type: 'video/mp4' }))
  fireEvent.loadedData(await screen.findByLabelText('분석한 영상'))
}

test('영상을 고르면 반복을 세고 항목별 결과와 반복별 표를 보여 준다', async () => {
  renderAt(<FormCheckPage />, '/form?lift=squat')
  expect(screen.getByRole('radio', { name: '스쿼트' })).toHaveAttribute('aria-checked', 'true')
  await analyze()
  const summary = await screen.findByRole('region', { name: '요약' })
  expect(within(summary).getByText('3회')).toBeInTheDocument()
  const checks = screen.getByRole('region', { name: '항목별 결과' })
  const depth = within(checks).getByText('하강 깊이 (무릎 각도)').closest('tr')!
  expect(within(depth).getByRole('img', { name: '좋음' })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '반복별' })).getAllByRole('row')).toHaveLength(4)
  expect(screen.queryByRole('region', { name: '고칠 점' })).not.toBeInTheDocument()
})

test('얕게 빨리 앉은 영상은 먼저 고칠 것을 알려 준다', async () => {
  next = shallowFrames
  renderAt(<FormCheckPage />, '/form?lift=squat')
  await analyze()
  const fixes = await screen.findByRole('region', { name: '고칠 점' })
  expect(within(fixes).getByText('하강 깊이 (무릎 각도)')).toBeInTheDocument()
  expect(within(fixes).getByText('하강 속도')).toBeInTheDocument()
})

test('종목을 바꾸면 같은 영상으로 다시 판정하고, 키는 기억한다', async () => {
  renderAt(<FormCheckPage />, '/form?lift=squat')
  const height = screen.getByLabelText('키 (cm)')
  await userEvent.clear(height)
  await userEvent.type(height, '182')
  await userEvent.tab()
  expect(localStorage.getItem('formHeightCm')).toBe('182')
  await analyze()
  await screen.findByRole('region', { name: '요약' })
  await userEvent.click(screen.getByRole('radio', { name: '벤치프레스' }))
  // 스쿼트 영상에는 팔꿈치 움직임이 없으니 벤치프레스로는 반복을 못 찾는다
  expect(await screen.findByText(/반복을 찾지 못했습니다/)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: '항목별 결과' })).not.toBeInTheDocument()
})
