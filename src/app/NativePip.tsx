import { useEffect, useState } from 'react'
import { useActiveSession, useExercisesMap } from '@/db/hooks'
import { formatClock, remainingSec } from '@/domain/rest'
import { countedSets } from '@/domain/session'
import { isNative, RestAlarm } from '@/lib/native'

const readRestEnd = () => {
  try {
    const v = Number(sessionStorage.getItem('restEndAt'))
    return v > 0 ? v : null
  } catch {
    return null
  }
}

/**
 * 앱(APK) 전용. 운동 중이면 홈·다른 앱으로 갈 때 작은 창이 되게 하고,
 * 작은 창일 때는 남은 휴식 시간을 크게 보여 준다 (휴식이 아니면 지금 할 종목과 세트).
 */
export function NativePip() {
  const session = useActiveSession()
  const exercises = useExercisesMap()
  const working = Boolean(session && session.items.length > 0)
  const [pip, setPip] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!isNative) return
    void RestAlarm.setPip({ enabled: working }).catch(() => {})
  }, [working])

  useEffect(() => {
    if (!isNative) return
    const on = (e: Event) => setPip(Boolean((e as CustomEvent<{ pip?: boolean }>).detail?.pip ?? (e as unknown as { pip?: boolean }).pip))
    window.addEventListener('pipchange', on)
    return () => window.removeEventListener('pipchange', on)
  }, [])

  useEffect(() => {
    if (!pip) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [pip])

  if (!isNative || !pip) return null
  const endAt = readRestEnd()
  const resting = endAt !== null && endAt > now
  const next = session?.items.find(it => it.sets.some(s => !s.done))
  const nextName = next ? (exercises.get(next.exerciseId)?.name ?? '') : ''
  const sets = next ? countedSets(next.sets) : []
  const doneCount = sets.filter(s => s.done).length

  return (
    <div
      role="timer"
      aria-label="작은 창"
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center gap-1 px-3 text-center ${resting ? 'bg-[#231f1e] text-[#f3eee6]' : 'bg-ok text-white'}`}
    >
      {resting ? (
        <>
          <div className="text-sm font-semibold opacity-75">휴식 중</div>
          <div className="num text-[22vw] leading-none font-extrabold">{formatClock(remainingSec(endAt, now))}</div>
        </>
      ) : (
        <>
          <div className="text-sm font-semibold opacity-85">{endAt !== null ? '휴식 끝 · 다음 세트' : '운동 중'}</div>
          <div className="w-full truncate text-[9vw] leading-tight font-bold">{nextName || '모든 세트 완료'}</div>
          {next && <div className="num text-[7vw] font-semibold opacity-90">{Math.min(doneCount + 1, sets.length)}/{sets.length}세트</div>}
        </>
      )}
    </div>
  )
}
