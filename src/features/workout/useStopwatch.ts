import { useCallback, useEffect, useState } from 'react'

/** 재는 중인 줄: 몇 번째 종목(item)의 몇 번째 세트(index)인지와 시작 시각 */
interface Running {
  item: number
  index: number
  startAt: number
}

function read(key: string): Running | null {
  try {
    const raw = localStorage.getItem(key)
    const v = raw ? (JSON.parse(raw) as Partial<Running>) : null
    return v && typeof v.item === 'number' && typeof v.index === 'number' && typeof v.startAt === 'number' ? (v as Running) : null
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
 * 운동 하나에 스톱워치 하나. 한 번에 한 줄만 잰다. 시작 시각만 기억하고 흐른 시간은 시계에서 다시 계산한다.
 * 앱이 꺼졌다 켜져도 이어지도록 시작 시각은 폰 저장소에 둔다.
 */
export function useStopwatch(key: string) {
  const [running, setRunning] = useState<Running | null>(() => read(key))
  const [now, setNow] = useState(() => Date.now())
  // 운동이 바뀌면(새로 시작해 id가 생기면) 그 운동의 스톱워치를 다시 읽는다
  const [readKey, setReadKey] = useState(key)
  if (readKey !== key) {
    setReadKey(key)
    setRunning(read(key))
  }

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
    (item: number, index: number) => {
      const next = { item, index, startAt: Date.now() }
      write(key, next)
      setNow(next.startAt)
      setRunning(next)
    },
    [key],
  )

  /** 멈추고, 재던 줄과 흐른 초를 돌려준다 */
  const stop = useCallback((): { item: number; index: number; sec: number } | null => {
    if (!running) return null
    const sec = Math.max(0, Math.floor((Date.now() - running.startAt) / 1000))
    write(key, null)
    setRunning(null)
    return { item: running.item, index: running.index, sec }
  }, [key, running])

  /** 시간을 적지 않고 그만둔다 */
  const discard = useCallback(() => {
    write(key, null)
    setRunning(null)
  }, [key])

  /** 종목 순서가 바뀌면 재던 종목 번호를 따라 바꾼다. null을 돌려주면 그만둔다 */
  const remap = useCallback(
    (fn: (item: number) => number | null) => {
      if (!running) return
      const item = fn(running.item)
      const next = item === null ? null : { ...running, item }
      write(key, next)
      setRunning(next)
    },
    [key, running],
  )

  return { item: running?.item ?? null, index: running?.index ?? null, elapsed, start, stop, discard, remap }
}

export type Stopwatch = ReturnType<typeof useStopwatch>
