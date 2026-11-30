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

export function vibrate(): void {
  try {
    navigator.vibrate?.([200, 100, 200])
  } catch {
    // 진동을 지원하지 않는 기기
  }
}

let lock: WakeLockSentinel | null = null
let wanted = false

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
  if (wanted && document.visibilityState === 'visible') void acquire()
})

export async function keepAwake(on: boolean): Promise<void> {
  wanted = on
  if (on) return acquire()
  try {
    await lock?.release()
  } catch {
    // 이미 풀린 잠금
  }
  lock = null
}
