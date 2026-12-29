import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoField } from './MemoField'

const onSave = vi.fn()
function Host({ initial = '' }) {
  const [memo, setMemo] = useState(initial)
  return <><MemoField saved={memo} onSave={m => { onSave(m); setMemo(m) }} /><button type="button">바깥</button></>
}
const box = () => screen.getByLabelText<HTMLInputElement>('종목 메모')
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
beforeEach(() => onSave.mockClear())

test('저장을 누르면 저장됨이 보인다', async () => {
  render(<Host />)
  expect(screen.queryByRole('status')).toBeNull()
  await userEvent.type(box(), '어깨 조심 ')
  expect(screen.queryByText('메모 저장됨')).toBeNull()
  await press('메모 저장')
  expect(onSave.mock.calls).toEqual([['어깨 조심']])
  expect(screen.getByText('메모 저장됨')).toBeInTheDocument()
})
test('취소하면 저장된 글로 돌아가고 저장하지 않는다', async () => {
  render(<Host initial="그립 넓게" />)
  await userEvent.type(box(), '!!')
  await press('메모 취소')
  await press('바깥')
  expect(box().value).toBe('그립 넓게')
  expect(onSave).not.toHaveBeenCalled()
})
test('삭제하고 되돌릴 수 있다', async () => {
  render(<Host initial="그립 넓게" />)
  await press('메모 삭제')
  expect(box().value).toBe('')
  await press('메모 되돌리기')
  expect(box().value).toBe('그립 넓게')
  expect(screen.getByText('메모 저장됨')).toBeInTheDocument()
})
test('저장을 누르지 않고 다른 곳을 눌러도 저장된다', async () => {
  render(<Host />)
  await userEvent.type(box(), '메모')
  await press('바깥')
  expect(onSave.mock.calls).toEqual([['메모']])
})
