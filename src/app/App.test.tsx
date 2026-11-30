import { render, screen } from '@testing-library/react'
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
