import { useEffect, useRef, useState } from 'react'
import { useSettings } from '@/db/hooks'
import { updateSettings } from '@/db/repo'
import { askNotify, audioRunning, clearRestNotice, notifyRestEnd, notifyRestRunning, notifyState, playBeep, scheduleBeep, vibrate } from '@/lib/alarm'
import { RestBar } from './RestBar'
import { useRestPip } from './restPip'
import { useRestTimer } from './useRestTimer'

/** 예약해 둔 알람. 운동 화면을 나갔다 와도 남도록 화면 밖에 둔다 */
let pending: { endAt: number; cancel: () => void } | null = null

/** 휴식 타이머와 그 표시. 종목을 바꿔도 이어지도록 운동 화면 맨 위에서 한 번만 쓴다 */
export function useRestDock() {
  const settings = useSettings()
  // 끝나는 시각에 소리를 예약해 두었으면 끝날 때 다시 울리지 않는다
  const scheduled = useRef(false)
  const cancelScheduled = useRef<(() => void) | null>(null)
  const rest = useRestTimer(() => {
    // 예약해 두었어도 그사이 소리 장치가 멈췄으면(화면 꺼짐, 전화 등) 예약한 소리는 나지 않는다. 지우고 바로 울린다
    if (settings.sound && (!scheduled.current || !audioRunning())) {
      cancelScheduled.current?.()
      cancelScheduled.current = null
      pending = null
      playBeep()
    }
    if (settings.vibrate) vibrate()
    if (settings.notify) void notifyRestEnd()
  })
  const { endAt } = rest

  // 다른 앱에 다녀오면 소리 시계가 멈췄다 가서 예약한 시각이 밀린다. 돌아왔을 때 다시 예약한다
  const [sync, setSync] = useState(0)
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState !== 'visible' || !pending) return
      pending.cancel()
      pending = null
      setSync(n => n + 1)
    }
    document.addEventListener('visibilitychange', resync)
    return () => document.removeEventListener('visibilitychange', resync)
  }, [])

  // 앱을 내려도 울리도록 끝나는 시각에 소리를 오디오 시계에 예약한다. 시각이 바뀌면 다시 예약한다.
  // 달력·식단 등 다른 화면으로 가도 예약은 지우지 않는다 (운동 화면이 닫혀도 울려야 한다)
  useEffect(() => {
    // 시각이 바뀌는 순간에는 예약이 없는 것으로 본다 (줄여서 바로 끝나면 끝날 때 직접 울려야 한다)
    const forget = () => {
      scheduled.current = false
      cancelScheduled.current = null
    }
    if (endAt !== null && settings.sound && pending?.endAt === endAt) {
      scheduled.current = true
      cancelScheduled.current = pending.cancel
      return forget
    }
    pending?.cancel()
    pending = null
    forget()
    // 휴식을 닫았거나 새 휴식이 시작됐으면 지난 알림은 치운다
    void clearRestNotice()
    if (endAt === null || !settings.sound || endAt <= Date.now()) return
    const cancel = scheduleBeep(endAt)
    scheduled.current = Boolean(cancel)
    cancelScheduled.current = cancel
    if (cancel) pending = { endAt, cancel }
    return forget
  }, [endAt, settings.sound, sync])

  // 앱을 내리면(화면 끄기, 홈, 다른 앱) 남은 시간을 알림으로 띄우고, 돌아오면 치운다
  const live = useRef({ endAt, remaining: rest.remaining, done: rest.done, notify: settings.notify })
  live.current = { endAt, remaining: rest.remaining, done: rest.done, notify: settings.notify }
  useEffect(() => {
    const onVisibility = () => {
      const v = live.current
      if (!v.notify || v.endAt === null || v.done) return
      if (document.visibilityState === 'hidden') void notifyRestRunning(v.endAt, Math.max(0, Math.ceil((v.endAt - Date.now()) / 1000)))
      else void clearRestNotice()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  const [perm, setPerm] = useState(notifyState)
  const canShowNotice = settings.notify && perm === 'granted'
  const enableNotice = async () => {
    const state = await askNotify()
    setPerm(state)
    if (state === 'granted') await updateSettings({ notify: true })
  }

  const pip = useRestPip(rest.endAt === null ? null : { remaining: rest.remaining, done: rest.done })
  const bar =
    rest.endAt === null ? null : (
      <RestBar
        remaining={rest.remaining} done={rest.done} onAdd={rest.add} onStop={rest.stop} onFloat={pip.supported ? pip.open : undefined}
        onEnableNotice={!canShowNotice && perm !== 'unsupported' && perm !== 'denied' ? () => void enableNotice() : undefined}
        noticeBlocked={settings.notify === false && perm === 'denied'}
      />
    )
  return { start: rest.start, stop: rest.stop, bar, source: rest.endAt === null ? null : rest.source, retarget: rest.retarget, remapSource: rest.remapSource }
}
