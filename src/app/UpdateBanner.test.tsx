import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { announceUpdate, UpdateBanner } from './UpdateBanner'

test('새 버전이 준비되면 알려 주고, 누르면 바꾼다', async () => {
  const apply = vi.fn()
  render(<UpdateBanner />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  act(() => announceUpdate(apply))
  expect(screen.getByRole('status')).toHaveTextContent('새 버전이 있습니다')
  await userEvent.click(screen.getByRole('button', { name: '지금 새로 고치기' }))
  expect(apply).toHaveBeenCalledTimes(1)
})
