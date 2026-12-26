import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { exportBackup, importBackup } from '@/db/backup'
import { db } from '@/db/db'
import { ensureSeeded } from '@/db/repo'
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

test('링크를 직접 넣으면 그 영상으로 열리고, 지우면 유튜브 검색으로 돌아간다', async () => {
  show(BENCH)
  await userEvent.click(await screen.findByRole('button', { name: '영상 링크 넣기' }))
  await userEvent.type(screen.getByLabelText('영상 링크'), '아무 말')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('링크를 찾지 못했습니다')
  await userEvent.clear(screen.getByLabelText('영상 링크'))
  await userEvent.type(screen.getByLabelText('영상 링크'), 'https://youtu.be/abc?si=x')
  await userEvent.click(screen.getByRole('button', { name: '저장' }))
  expect(await screen.findByRole('link', { name: '자세 영상 보기 (유튜브)' })).toHaveAttribute('href', 'https://youtu.be/abc')
  await userEvent.click(screen.getByRole('button', { name: '영상 링크 바꾸기' }))
  await userEvent.click(screen.getByRole('button', { name: /링크 지우기/ }))
  expect(await screen.findByRole('link', { name: /영상 찾기/ })).toBeInTheDocument()
})

test('넣은 링크는 백업·복원과 종목 데이터 갱신 뒤에도 남는다', async () => {
  await db.exercises.update(BENCH, { videoUrl: 'https://youtu.be/abc' })
  const file = await exportBackup(1)
  await db.exercises.update(BENCH, { videoUrl: undefined })
  await importBackup(file)
  expect((await db.exercises.get(BENCH))!.videoUrl).toBe('https://youtu.be/abc')
  await db.kv.clear()
  await ensureSeeded()
  expect((await db.exercises.get(BENCH))!.videoUrl).toBe('https://youtu.be/abc')
})
