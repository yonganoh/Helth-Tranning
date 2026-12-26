import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { BENCH, resetDb } from '@/test/fixtures'
import { ExerciseInfo } from './ExerciseInfo'

beforeEach(resetDb)

const show = (id: string) => render(<MemoryRouter><ExerciseInfo exerciseId={id} onClose={() => {}} /></MemoryRouter>)

test('데드리프트는 정해 둔 영상으로, 다른 종목은 유튜브 검색으로 연결된다', async () => {
  const { unmount } = show('Barbell_Deadlift')
  expect(await screen.findByRole('link', { name: /자세 영상 보기/ })).toHaveAttribute('href', 'https://www.instagram.com/reel/DcqDB7WhMZi/')
  unmount()
  show(BENCH)
  expect(await screen.findByRole('link', { name: /영상 찾기/ })).toHaveAttribute('href', expect.stringContaining('youtube.com/results'))
})
