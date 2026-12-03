import { useSettings } from '@/db/hooks'
import { playBeep, vibrate } from '@/lib/alarm'
import { RestBar } from './RestBar'
import { useRestTimer } from './useRestTimer'

/** 휴식 타이머와 그 표시. 종목을 바꿔도 이어지도록 운동 화면 맨 위에서 한 번만 쓴다 */
export function useRestDock() {
  const settings = useSettings()
  const rest = useRestTimer(() => {
    if (settings.sound) playBeep()
    if (settings.vibrate) vibrate()
  })
  const bar =
    rest.endAt === null ? null : <RestBar remaining={rest.remaining} done={rest.done} onAdd={rest.add} onStop={rest.stop} />
  return { start: rest.start, stop: rest.stop, bar, source: rest.endAt === null ? null : rest.source, retarget: rest.retarget, remapSource: rest.remapSource }
}
