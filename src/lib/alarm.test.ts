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

test('스트레칭 창을 닫아도 운동 화면이 요청한 화면 켜짐 유지는 남는다', async () => {
  const sentinel = { released: false, release: vi.fn(async () => { sentinel.released = true }) }
  const request = vi.fn(async () => sentinel)
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })

  await keepAwake(true) // 운동 화면
  await keepAwake(true) // 스트레칭 창
  await keepAwake(false) // 스트레칭 창 닫음
  expect(sentinel.release).not.toHaveBeenCalled()

  await keepAwake(false) // 운동 화면도 나감
  expect(sentinel.release).toHaveBeenCalledTimes(1)
  await keepAwake(false) // 더 불러도 음수가 되지 않는다
  await keepAwake(true)
  expect(request).toHaveBeenCalledTimes(2)
  await keepAwake(false)
})
