import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'

test('하단 탭 4개와 설정 버튼이 보인다', () => {
  render(<App />)
  for (const name of ['달력', '운동', '통계', '신체'])
    expect(screen.getByRole('link', { name })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '설정' })).toBeInTheDocument()
})

test('통계 탭은 준비 중 안내를 보여 준다', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('link', { name: '통계' }))
  expect(screen.getByText('다음 단계에서 추가됩니다')).toBeInTheDocument()
})
