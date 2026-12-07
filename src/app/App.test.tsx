import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'

test('하단 탭 5개와 설정 버튼이 보인다', () => {
  render(<App />)
  for (const name of ['달력', '운동', '식단', '통계', '신체'])
    expect(screen.getByRole('link', { name })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '설정' })).toBeInTheDocument()
})

test('통계와 신체 탭이 열린다', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('link', { name: '통계' }))
  expect(await screen.findByRole('heading', { name: '통계' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: '신체' }))
  expect(await screen.findByRole('heading', { name: '신체' })).toBeInTheDocument()
})

test('위 바의 버튼으로 화면 밝기와 소리를 바로 바꾼다', async () => {
  const { getSettings } = await import('@/db/repo')
  const { resetDb } = await import('@/test/fixtures')
  await resetDb()
  render(<App />)
  const theme = await screen.findByRole('button', { name: '어두운 화면으로' })
  await userEvent.click(theme)
  await screen.findByRole('button', { name: '밝은 화면으로' })
  await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true))
  expect((await getSettings()).theme).toBe('dark')

  const sound = screen.getByRole('button', { name: '소리' })
  expect(sound).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(sound)
  await waitFor(() => expect(sound).toHaveAttribute('aria-pressed', 'false'))
  expect((await getSettings()).sound).toBe(false)
})
