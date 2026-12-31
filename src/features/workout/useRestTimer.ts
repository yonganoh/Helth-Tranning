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

/** 어느 종목(item)의 몇 번째 세트(index) 뒤 휴식인지와 그때 정한 휴식 초 */
export interface RestSource { item: number; index: number; sec: number }

const SOURCE_KEY = 'restSource'
function readSource(): RestSource | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(SOURCE_KEY) ?? 'null') as RestSource | null
    return v && Number.isInteger(v.item) && Number.isInteger(v.index) && Number.isFinite(v.sec) ? v : null
  } catch {
    return null
  }
}
function saveSource(v: RestSource | null) {
  try {
    if (v) sessionStorage.setItem(SOURCE_KEY, JSON.stringify(v))
    else sessionStorage.removeItem(SOURCE_KEY)
  } catch {
    // 저장소를 못 써도 타이머는 돈다
  }
}

/** 끝나는 시각만 기억하고 남은 시간은 매번 시계에서 다시 계산한다 */
export function useRestTimer(onDone: () => void) {
  const [endAt, setEndAt] = useState<number | null>(readSaved)
  const [source, setSourceState] = useState<RestSource | null>(() => (readSaved() ? readSource() : null))
  const setSource = useCallback((v: RestSource | null) => {
    saveSource(v)
    setSourceState(v)
  }, [])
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

  const start = useCallback(
    (sec: number, from?: { item: number; index: number }) => {
      set(Date.now() + sec * 1000)
      setSource(from ? { ...from, sec } : null)
    },
    [set, setSource],
  )
  const stop = useCallback(() => {
    set(null)
    setSource(null)
  }, [set, setSource])
  const add = useCallback(
    (deltaSec: number) => {
      if (endAt === null) return
      set(Math.max(Date.now(), endAt + deltaSec * 1000))
    },
    [endAt, set],
  )
  /** 돌고 있는 휴식의 세트 휴식 값이 바뀌었다. 바뀐 만큼 끝 시각을 옮긴다 (이미 끝났으면 그대로) */
  const retarget = useCallback(
    (sec: number) => {
      if (endAt === null || !source || sec === source.sec) return
      if (endAt > Date.now()) set(Math.max(Date.now(), endAt + (sec - source.sec) * 1000))
      setSource({ ...source, sec })
    },
    [endAt, source, set, setSource],
  )
  /** 종목 순서가 바뀌거나 지워지면 휴식이 어느 종목 것인지 다시 맞춘다. null이면 연결만 끊는다 */
  const remapSource = useCallback(
    (fn: (item: number) => number | null) => {
      if (!source) return
      const item = fn(source.item)
      setSource(item === null ? null : { ...source, item })
    },
    [source, setSource],
  )

  /** 세트 순서를 바꿨을 때 휴식을 시작한 세트의 자리를 따라간다 */
  const remapSetSource = useCallback((fn: (index: number) => number) => {
    if (source) setSource({ ...source, index: fn(source.index) })
  }, [source, setSource])

  return { endAt, remaining, done, start, add, stop, source, retarget, remapSource, remapSetSource }
}
