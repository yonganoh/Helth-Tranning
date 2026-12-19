let audio: AudioContext | null = null

/** 첫 터치 때 불러 두면 이후 소리가 막히지 않는다 */
export function primeAudio(): void {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    audio = null
  }
}

export function playBeep(): void {
  primeAudio()
  if (!audio) return
  for (const delay of [0, 0.25, 0.5]) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = 880
    osc.connect(gain)
    gain.connect(audio.destination)
    const t = audio.currentTime + delay
    gain.gain.setValueAtTime(0.3, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
    osc.start(t)
    osc.stop(t + 0.22)
  }
}

/**
 * 정해진 시각(ms)에 울릴 소리를 오디오 시계에 미리 예약한다. 화면 타이머와 달리 앱을 내려도 소리가 난다.
 * 기다리는 동안은 들리지 않을 만큼 작은 소리를 계속 내서 브라우저가 소리 장치를 멈추지 않게 한다.
 * 예약을 못 하면 null. 돌려주는 함수를 부르면 예약을 지운다.
 */
export function scheduleBeep(atMs: number): (() => void) | null {
  primeAudio()
  const ctx = audio
  // 소리 장치가 멈춰 있으면(새로 고친 직후 등) 예약해도 울리지 않으므로, 끝날 때 바로 울리게 맡긴다
  if (!ctx || ctx.state !== 'running') return null
  try {
    const start = ctx.currentTime + Math.max(0, (atMs - Date.now()) / 1000)
    const nodes: OscillatorNode[] = []
    const keep = ctx.createOscillator()
    const keepGain = ctx.createGain()
    keepGain.gain.value = 0.0005
    keep.connect(keepGain)
    keepGain.connect(ctx.destination)
    keep.start()
    keep.stop(start + 2)
    nodes.push(keep)
    for (const delay of [0, 0.25, 0.5, 1.2, 1.45, 1.7]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      osc.connect(gain)
      gain.connect(ctx.destination)
      const t = start + delay
      gain.gain.setValueAtTime(0.0001, ctx.currentTime)
      gain.gain.setValueAtTime(0.35, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
      osc.start(t)
      osc.stop(t + 0.22)
      nodes.push(osc)
    }
    return () => {
      for (const n of nodes) {
        try {
          n.stop()
          n.disconnect()
        } catch {
          // 이미 끝난 소리
        }
      }
    }
  } catch {
    return null
  }
}

export function vibrate(): void {
  try {
    navigator.vibrate?.([200, 100, 200])
  } catch {
    // 진동을 지원하지 않는 기기
  }
}

/** 소리 장치가 지금 소리를 낼 수 있는 상태인지. 화면이 꺼지거나 전화가 오면 브라우저가 멈춰 둔다 */
export function audioRunning(): boolean {
  return audio?.state === 'running'
}

let lock: WakeLockSentinel | null = null
// 화면 켜짐을 원하는 곳의 수 (운동 화면, 스트레칭 창). 한 곳이 끝나도 다른 곳이 남아 있으면 유지한다
let holders = 0

async function acquire(): Promise<void> {
  try {
    if (lock && !lock.released) return
    lock = (await navigator.wakeLock?.request('screen')) ?? null
  } catch {
    lock = null
  }
}

// 화면이 가려지면 브라우저가 잠금을 풀어 버리므로, 돌아왔을 때 다시 요청한다
document.addEventListener('visibilitychange', () => {
  if (holders > 0 && document.visibilityState === 'visible') void acquire()
})

export async function keepAwake(on: boolean): Promise<void> {
  holders = Math.max(0, holders + (on ? 1 : -1))
  if (holders > 0) return acquire()
  try {
    await lock?.release()
  } catch {
    // 이미 풀린 잠금
  }
  lock = null
}

const REST_TAG = 'rest-end'

export type NotifyState = NotificationPermission | 'unsupported'

export function notifyState(): NotifyState {
  return typeof Notification === 'undefined' || !navigator.serviceWorker ? 'unsupported' : Notification.permission
}

/** 알림 권한을 묻는다. 버튼을 누른 자리에서 불러야 창이 뜬다 */
export async function askNotify(): Promise<NotifyState> {
  if (notifyState() === 'unsupported') return 'unsupported'
  try {
    return await Notification.requestPermission()
  } catch {
    return notifyState()
  }
}

/** 휴대폰 알림으로 알린다. 화면이 꺼져 있거나 다른 앱을 보고 있어도 뜨고, 휴대폰 설정대로 소리·진동이 난다 */
export async function notifyRestEnd(title = '휴식 끝', body = '다음 세트를 시작하세요.'): Promise<boolean> {
  if (notifyState() !== 'granted') return false
  try {
    const reg = await navigator.serviceWorker.ready
    await reg.showNotification(title, { body, tag: REST_TAG, renotify: true, vibrate: [300, 150, 300, 150, 300], icon: './icons/icon-192.png' } as NotificationOptions)
    return true
  } catch {
    return false
  }
}

/**
 * 앱을 내렸을 때 남은 휴식을 알림으로 보여 준다. 끝나는 시각을 적고 소리 없이 띄운다.
 * 끝나면 같은 자리의 "휴식 끝" 알림으로 바뀌며 그때 소리·진동이 난다.
 */
export async function notifyRestRunning(endAt: number, remainingSec: number): Promise<boolean> {
  if (notifyState() !== 'granted') return false
  const end = new Date(endAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', second: '2-digit' })
  const left = `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`
  try {
    const reg = await navigator.serviceWorker.ready
    await reg.showNotification(`휴식 중 · ${left} 남음`, {
      body: `${end}에 끝납니다. 끝나면 다시 알려 드립니다.`, tag: REST_TAG, silent: true, timestamp: endAt, requireInteraction: true,
      icon: './icons/icon-192.png',
    } as NotificationOptions)
    return true
  } catch {
    return false
  }
}

/** 떠 있는 휴식 알림을 지운다 (다음 세트를 시작했거나 휴식을 닫았을 때) */
export async function clearRestNotice(): Promise<void> {
  try {
    if (notifyState() !== 'granted') return
    const reg = await navigator.serviceWorker.getRegistration()
    for (const n of (await reg?.getNotifications({ tag: REST_TAG })) ?? []) n.close()
  } catch {
    // 알림을 못 지워도 앱은 그대로 쓴다
  }
}

/** 알람이 안 울릴 때 무엇이 막혔는지 보여 주기 위한 상태 */
export function alarmStatus() {
  return {
    audio: audio?.state ?? 'none',
    vibrate: typeof navigator.vibrate === 'function',
    wakeLock: 'wakeLock' in navigator,
    notify: notifyState(),
  }
}
