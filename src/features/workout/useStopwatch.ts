import { useCallback, useEffect, useState } from 'react'

interface Running {
  index: number
  startAt: number
}

function read(key: string): Running | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Running) : null
  } catch {
    return null
  }
}

function write(key: string, value: Running | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
  } catch {
    // 저장소를 못 써도 스톱워치는 돈다
  }
}

/**
 * 한 번에 한 줄만 재는 스톱워치. 시작 시각만 기억하고 흐른 시간은 시계에서 다시 계산한다.
 * 앱이 꺼졌다 켜져도 이어지도록 시작 시각은 폰 저장소에 둔다.
 */
export function useStopwatch(key: string) {
  const [running, setRunning] = useState<Running | null>(() => read(key))
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])

  const elapsed = running ? Math.max(0, Math.floor((now - running.startAt) / 1000)) : 0

  const start = useCallback(
    (index: number) => {
      const next = { index, startAt: Date.now() }
      write(key, next)
      setNow(next.startAt)
      setRunning(next)
    },
    [key],
  )

  /** 멈추고, 재던 줄과 흐른 초를 돌려준다 */
  const stop = useCallback((): { index: number; sec: number } | null => {
    if (!running) return null
    const sec = Math.max(0, Math.floor((Date.now() - running.startAt) / 1000))
    write(key, null)
    setRunning(null)
    return { index: running.index, sec }
  }, [key, running])

  /** 시간을 적지 않고 그만둔다 */
  const discard = useCallback(() => {
    write(key, null)
    setRunning(null)
  }, [key])

  return { index: running?.index ?? null, elapsed, start, stop, discard }
}
