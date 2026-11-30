import { useCallback, useEffect, useRef, useState } from 'react'
import { remainingSec } from '@/domain/rest'

const KEY = 'restEndAt'

function readSaved(): number | null {
  try {
    const v = Number(sessionStorage.getItem(KEY))
    return v > 0 ? v : null
  } catch {
    return null
  }
}

function save(endAt: number | null) {
  try {
    if (endAt === null) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, String(endAt))
  } catch {
    // 저장소를 못 써도 타이머는 돈다
  }
}

/** 끝나는 시각만 기억하고 남은 시간은 매번 시계에서 다시 계산한다 */
export function useRestTimer(onDone: () => void) {
  const [endAt, setEndAt] = useState<number | null>(readSaved)
  const [now, setNow] = useState(() => Date.now())
  // 새로 열었을 때 이미 지난 휴식은 다시 울리지 않는다
  const fired = useRef(endAt !== null && endAt <= Date.now())
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    if (endAt === null) return
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [endAt])

  const remaining = endAt === null ? 0 : remainingSec(endAt, now)
  const done = endAt !== null && remaining === 0

  useEffect(() => {
    if (done && !fired.current) {
      fired.current = true
      onDoneRef.current()
    }
  }, [done])

  const set = useCallback((next: number | null) => {
    fired.current = false
    save(next)
    setNow(Date.now())
    setEndAt(next)
  }, [])

  const start = useCallback((sec: number) => set(Date.now() + sec * 1000), [set])
  const stop = useCallback(() => set(null), [set])
  const add = useCallback(
    (deltaSec: number) => {
      if (endAt === null) return
      set(Math.max(Date.now(), endAt + deltaSec * 1000))
    },
    [endAt, set],
  )

  return { endAt, remaining, done, start, add, stop }
}
