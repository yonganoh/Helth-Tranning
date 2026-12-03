import { useEffect, useRef } from 'react'
import { useSettings } from '@/db/hooks'
import { playBeep, scheduleBeep, vibrate } from '@/lib/alarm'
import { RestBar } from './RestBar'
import { useRestPip } from './restPip'
import { useRestTimer } from './useRestTimer'

/** 휴식 타이머와 그 표시. 종목을 바꿔도 이어지도록 운동 화면 맨 위에서 한 번만 쓴다 */
export function useRestDock() {
  const settings = useSettings()
  // 끝나는 시각에 소리를 예약해 두었으면 끝날 때 다시 울리지 않는다
  const scheduled = useRef(false)
  const rest = useRestTimer(() => {
    if (settings.sound && !scheduled.current) playBeep()
    if (settings.vibrate) vibrate()
  })
  const { endAt } = rest

  // 앱을 내려도 울리도록 끝나는 시각에 소리를 오디오 시계에 예약한다. 시각이 바뀌면 다시 예약한다
  useEffect(() => {
    scheduled.current = false
    if (endAt === null || !settings.sound || endAt <= Date.now()) return
    const cancel = scheduleBeep(endAt)
    scheduled.current = Boolean(cancel)
    return () => {
      cancel?.()
      scheduled.current = false
    }
  }, [endAt, settings.sound])

  const pip = useRestPip(rest.endAt === null ? null : { remaining: rest.remaining, done: rest.done })
  const bar =
    rest.endAt === null ? null : (
      <RestBar remaining={rest.remaining} done={rest.done} onAdd={rest.add} onStop={rest.stop} onFloat={pip.supported ? pip.open : undefined} />
    )
  return { start: rest.start, stop: rest.stop, bar, source: rest.endAt === null ? null : rest.source, retarget: rest.retarget, remapSource: rest.remapSource }
}
