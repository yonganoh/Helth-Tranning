import { keepAwake } from './alarm'

test('다른 앱에 다녀오면 화면 켜짐 유지를 다시 요청한다', async () => {
  const sentinel = { released: false, release: vi.fn(async () => {}) }
  const request = vi.fn(async () => sentinel)
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })

  await keepAwake(true)
  expect(request).toHaveBeenCalledTimes(1)

  sentinel.released = true // 브라우저가 화면이 가려질 때 풀어 버린다
  document.dispatchEvent(new Event('visibilitychange'))
  await Promise.resolve()
  expect(request).toHaveBeenCalledTimes(2)

  await keepAwake(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await Promise.resolve()
  expect(request).toHaveBeenCalledTimes(2)
})
