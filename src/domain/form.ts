/**
 * 자세 분석: 영상에서 뽑은 관절 좌표(프레임마다 33개)로 반복을 나누고 각도·속도를 재서 판정한다.
 * 카메라 한 대의 2D 추정이므로 옆에서 찍은 영상이 기준이다. 값은 참고용이다.
 */

export type Lift = 'squat' | 'deadlift' | 'bench' | 'ohp'

export const LIFT_NAMES: Record<Lift, string> = {
  squat: '스쿼트',
  deadlift: '데드리프트',
  bench: '벤치프레스',
  ohp: '오버헤드프레스',
}

/** 찍는 방법 안내 */
export const LIFT_TIPS: Record<Lift, string> = {
  squat: '옆에서, 허리 높이로, 머리부터 발끝까지 나오게',
  deadlift: '옆에서, 허리 높이로, 바와 발이 다 나오게',
  bench: '옆에서, 벤치 높이보다 조금 위에서, 팔과 엉덩이가 나오게',
  ohp: '옆에서, 가슴 높이로, 머리 위로 뻗은 손까지 나오게',
}

/** 영상 좌표 (픽셀). v는 보이는 정도 0~1 */
export interface Pt {
  x: number
  y: number
  v: number
}

/** 한 프레임. 사람을 못 찾았으면 pts가 null */
export interface PoseFrame {
  /** 초 */
  t: number
  pts: Pt[] | null
}

export type Status = 'good' | 'fix' | 'note'

export interface Check {
  id: string
  name: string
  /** 결과 (예: "무릎 92~98°") */
  value: string
  /** 기준 (예: "100° 이하") */
  standard: string
  status: Status
  /** 고칠 때 한 줄 */
  tip?: string
}

export interface RepResult {
  /** 1부터 */
  n: number
  /** 반복 구간 (초) */
  start: number
  end: number
  /** 맨 아래(벤치·스쿼트) 또는 맨 위(데드·오버헤드)의 주 관절 각도 */
  peak: number
  /** 내리는 시간, 올리는 시간 (초) */
  eccSec: number | null
  conSec: number | null
  /** 올릴 때 평균 속도 (m/s, 손목 기준) */
  conSpeed: number | null
  score: number
  /** 이 반복에서 걸린 항목 */
  issues: string[]
}

export interface FormReport {
  lift: Lift
  side: 'left' | 'right'
  reps: RepResult[]
  checks: Check[]
  /** 반복 점수 평균 */
  score: number
  /** 주 관절 각도 흐름 (그래프용) */
  series: { t: number; angle: number }[]
  /** 영상이 분석에 맞지 않을 때 알림 */
  warnings: string[]
  /** 주 관절 이름 (그래프 제목) */
  jointName: string
}

/** MediaPipe 관절 번호. 왼쪽은 홀수, 오른쪽은 짝수 */
const J = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
}
type Joints = typeof J.left

const deg = (r: number) => (r * 180) / Math.PI
const r1 = (n: number) => Math.round(n * 10) / 10
const r0 = Math.round

/** b에서 a와 c를 잇는 두 선 사이의 각도 (0~180°) */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  const ux = a.x - b.x
  const uy = a.y - b.y
  const vx = c.x - b.x
  const vy = c.y - b.y
  const cos = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1)
  return deg(Math.acos(Math.max(-1, Math.min(1, cos))))
}

/** from→to 선이 세로(위쪽)에서 벌어진 각도 (0~180°) */
export function fromVertical(from: Pt, to: Pt): number {
  return deg(Math.atan2(Math.abs(to.x - from.x), from.y - to.y))
}

/** 이동 평균으로 떨림을 줄인다 */
export function smooth(xs: number[], half = 2): number[] {
  return xs.map((_, i) => {
    let s = 0
    let n = 0
    for (let k = Math.max(0, i - half); k <= Math.min(xs.length - 1, i + half); k++) {
      s += xs[k]
      n++
    }
    return s / n
  })
}

const median = (xs: number[]) => {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}
const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** 반복 구간. 주 관절 값을 "가운데 극값이 최소"가 되게 뒤집어 다룬다 */
export interface RepSpan {
  /** 가운데(가장 굽힌/가장 편) 프레임 */
  center: number
  /** 가운데로 다가가기 시작한 프레임, 가운데 근처에 닿은 프레임 */
  approachStart: number
  approachEnd: number
  /** 가운데에서 떠난 프레임, 다 돌아온 프레임. 영상이 먼저 끝나면 null */
  leaveStart: number | null
  leaveEnd: number | null
}

/**
 * 값 흐름에서 반복을 찾는다. 값이 작아졌다가 돌아오는 골짜기 하나가 한 번이다.
 * 범위의 35%/75% 문턱으로 오르내림을 가린다(떨림에 흔들리지 않게).
 * 움직임의 시작·끝은 속도로 잡는다: 그 구간 최고 속도의 12%보다 느린 때는 멈춰 있는 것으로 본다
 */
export function findReps(v: number[], minRange = 25): RepSpan[] {
  if (v.length < 5) return []
  const lo = Math.min(...v)
  const hi = Math.max(...v)
  const range = hi - lo
  if (range < minRange) return []
  const low = lo + 0.35 * range
  const high = lo + 0.75 * range
  // 상태: 1 위, -1 아래, 그 사이는 앞 상태를 잇는다
  const state: number[] = []
  let cur = 0
  for (const x of v) {
    if (x >= high) cur = 1
    else if (x <= low) cur = -1
    state.push(cur)
  }
  const speed = v.map((_, i) => Math.abs(v[Math.min(v.length - 1, i + 1)] - v[Math.max(0, i - 1)]) / 2)
  /** [a, b] 안에서 가장 빠른 프레임과, 그 앞뒤로 느려지는 첫 프레임 */
  const motion = (a: number, b: number): [number, number] => {
    let fast = a
    for (let i = a; i <= b; i++) if (speed[i] > speed[fast]) fast = i
    const slow = speed[fast] * 0.12
    let s = fast
    while (s > a && speed[s - 1] > slow) s--
    let e = fast
    while (e < b && speed[e + 1] > slow) e++
    return [Math.max(a, s - 1), Math.min(b, e + 1)]
  }
  const spans: RepSpan[] = []
  for (let i = 0; i < v.length; i++) {
    if (state[i] !== -1) continue
    let b = i
    while (b + 1 < v.length && state[b + 1] === -1) b++
    const a = i
    i = b
    // 앞에 "위"가 없으면 반복의 시작을 못 본 것이다
    let p = a - 1
    while (p >= 0 && state[p] !== 1) p--
    if (p < 0) continue
    let center = a
    for (let k = a; k <= b; k++) if (v[k] < v[center]) center = k
    // 앞 봉우리 (앞쪽 "위" 구간에서 가장 높은 곳 중 마지막)
    let peakBefore = p
    for (let q = p; q >= 0 && state[q] === 1; q--) if (v[q] > v[peakBefore]) peakBefore = q
    const [approachStart, approachEnd] = motion(peakBefore, center)
    let leaveStart: number | null = null
    let leaveEnd: number | null = null
    let s = b + 1
    while (s < v.length && state[s] !== 1) s++
    if (s < v.length) {
      // 뒤 봉우리 (뒤쪽 "위" 구간에서 처음 가장 높은 곳)
      let peakAfter = s
      for (let q = s; q < v.length && state[q] === 1; q++) if (v[q] > v[peakAfter]) peakAfter = q
      ;[leaveStart, leaveEnd] = motion(center, peakAfter)
    }
    spans.push({ center, approachStart, approachEnd, leaveStart, leaveEnd })
  }
  return spans
}

interface LiftSpec {
  jointName: string
  /** 주 관절 각도 */
  primary: (p: Pt[], j: Joints) => number
  /** true: 가장 굽힌 때가 반복의 가운데 (스쿼트·벤치). false: 가장 편 때 (데드·오버헤드) */
  flexCenter: boolean
}

const SPECS: Record<Lift, LiftSpec> = {
  squat: { jointName: '무릎 각도', primary: (p, j) => angleAt(p[j.hip], p[j.knee], p[j.ankle]), flexCenter: true },
  bench: { jointName: '팔꿈치 각도', primary: (p, j) => angleAt(p[j.shoulder], p[j.elbow], p[j.wrist]), flexCenter: true },
  deadlift: { jointName: '엉덩이 각도', primary: (p, j) => angleAt(p[j.shoulder], p[j.hip], p[j.knee]), flexCenter: false },
  ohp: { jointName: '팔꿈치 각도', primary: (p, j) => angleAt(p[j.shoulder], p[j.elbow], p[j.wrist]), flexCenter: false },
}

/** 넓적다리+정강이 길이는 키의 약 0.49배 (인체 치수 평균) */
const LEG_PER_HEIGHT = 0.491

/** 판정 기준 */
export const STANDARDS = {
  minEccSec: 1.0,
  squatDepth: 100,
  squatLean: 50,
  lockKnee: 165,
  deadLock: 170,
  deadLean: 10,
  barDrift: 5,
  benchBottom: 90,
  benchLock: 160,
  forearm: 15,
  ohpLock: 165,
  ohpArm: 12,
  ohpLean: 10,
  speedLoss: 20,
}

/**
 * 영상 프레임들을 분석한다.
 * heightCm: 키. 길이·속도를 cm·m/s로 바꿀 때 쓴다 (다리 길이로 영상 배율을 잡는다)
 */
export function analyzeForm(frames: PoseFrame[], lift: Lift, heightCm = 175): FormReport {
  const spec = SPECS[lift]
  const warnings: string[] = []
  const seen = frames.filter((f): f is { t: number; pts: Pt[] } => f.pts !== null && f.pts.length >= 33)
  const empty: FormReport = { lift, side: 'left', reps: [], checks: [], score: 0, series: [], warnings, jointName: spec.jointName }
  if (seen.length < 10) {
    warnings.push('사람을 거의 찾지 못했습니다. 전신이 밝게 나오도록 다시 찍어 주세요.')
    return empty
  }
  // 카메라 쪽(잘 보이는 쪽) 관절을 쓴다
  const vis = (j: Joints) => seen.reduce((a, f) => a + Object.values(j).reduce((b, k) => b + f.pts[k].v, 0), 0)
  const side: 'left' | 'right' = vis(J.left) >= vis(J.right) ? 'left' : 'right'
  const j = J[side]
  const meanVis = vis(j) / (seen.length * Object.keys(j).length)
  if (meanVis < 0.5) warnings.push('관절이 잘 안 보이는 프레임이 많습니다. 옆에서, 전신이 나오게 찍으면 더 정확합니다.')
  // 정면 영상: 양 어깨 사이가 몸통 길이에 비해 넓다
  const shoulderSpread = median(seen.map(f => Math.abs(f.pts[11].x - f.pts[12].x) / (dist(f.pts[j.shoulder], f.pts[j.hip]) || 1)))
  if (shoulderSpread > 0.45) warnings.push('정면에 가깝게 찍힌 것 같습니다. 옆에서 찍어야 각도가 정확합니다.')

  // 영상 배율 (m/픽셀): 다리가 가장 길게 보이는 때를 기준으로
  const legPx = quantile(seen.map(f => dist(f.pts[j.hip], f.pts[j.knee]) + dist(f.pts[j.knee], f.pts[j.ankle])), 0.9)
  const mPerPx = (LEG_PER_HEIGHT * heightCm) / 100 / (legPx || 1)
  const cm = (px: number) => px * mPerPx * 100

  const t = seen.map(f => f.t)
  const P = seen.map(f => f.pts)
  const angle = smooth(P.map(p => spec.primary(p, j)))
  const series = angle.map((a, i) => ({ t: r1(t[i] * 10) / 10, angle: r0(a) }))
  // 가운데가 최소가 되게 뒤집어 반복을 찾는다
  const spans = findReps(spec.flexCenter ? angle : angle.map(a => -a))
  if (spans.length === 0) {
    warnings.push('반복을 찾지 못했습니다. 한 번 이상 끝까지 움직인 영상인지, 옆에서 찍었는지 확인해 주세요.')
    return { ...empty, side, series, warnings }
  }

  const wristY = smooth(P.map(p => p[j.wrist].y))
  const at = (i: number) => P[i]
  const sec = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.max(0, t[b] - t[a]))
  /** 올리는 구간 [시작, 끝] 프레임 */
  const conRange = (s: RepSpan): [number, number] | null =>
    spec.flexCenter ? (s.leaveStart === null || s.leaveEnd === null ? null : [s.leaveStart, s.leaveEnd]) : [s.approachStart, s.approachEnd]
  const eccRange = (s: RepSpan): [number, number] | null =>
    spec.flexCenter ? [s.approachStart, s.approachEnd] : s.leaveStart === null || s.leaveEnd === null ? null : [s.leaveStart, s.leaveEnd]

  const reps: RepResult[] = spans.map((s, k) => {
    const con = conRange(s)
    const ecc = eccRange(s)
    const conSec = con ? sec(con[0], con[1]) : null
    const rise = con ? Math.abs(wristY[con[0]] - wristY[con[1]]) : 0
    return {
      n: k + 1,
      start: r1(t[s.approachStart]),
      end: r1(t[s.leaveEnd ?? s.center]),
      peak: r0(angle[s.center]),
      eccSec: ecc ? r1(sec(ecc[0], ecc[1])!) : null,
      conSec: conSec === null ? null : r1(conSec),
      conSpeed: conSec ? Math.round((rise * mPerPx) / conSec * 100) / 100 : null,
      score: 100,
      issues: [],
    }
  })

  const checks: Check[] = []
  /** 맨 위에 머문 구간(다 올라온 때부터 내리기 시작할 때까지)에서 가장 큰 값. 뒤로 젖히면 관절 각도가 오히려 줄어 가운데를 비껴가기 때문이다 */
  const topWindowMax = (s: RepSpan, f: (i: number) => number) => {
    let m = -Infinity
    for (let i = s.approachEnd; i <= (s.leaveStart ?? s.center); i++) m = Math.max(m, f(i))
    return m
  }
  const flag = (rep: RepResult, issue: string, penalty: number) => {
    if (!rep.issues.includes(issue)) rep.issues.push(issue)
    rep.score = Math.max(0, rep.score - penalty)
  }
  /** 반복마다 잰 값으로 항목 하나를 만든다. bad/meh: 그 반복이 고칠 점/참고인가 */
  const perRep = (
    id: string, name: string, values: (number | null)[], fmt: (lo: number, hi: number) => string, standard: string,
    bad: (x: number) => boolean, meh: (x: number) => boolean, tip: string,
  ) => {
    const xs = values.filter((x): x is number => x !== null && Number.isFinite(x))
    if (xs.length === 0) return
    values.forEach((x, k) => {
      if (x === null || !Number.isFinite(x)) return
      if (bad(x)) flag(reps[k], name, 20)
      else if (meh(x)) flag(reps[k], name, 8)
    })
    const nBad = xs.filter(bad).length
    const nMeh = xs.filter(meh).length
    const status: Status = nBad > 0 ? 'fix' : nMeh > 0 ? 'note' : 'good'
    checks.push({ id, name, value: fmt(Math.min(...xs), Math.max(...xs)), standard, status, tip: status === 'good' ? undefined : tip })
  }
  const range = (unit: string, digits = 0) => (lo: number, hi: number) => {
    const f = (n: number) => (digits ? r1(n) : r0(n)).toString()
    return f(lo) === f(hi) ? `${f(lo)}${unit}` : `${f(lo)} ~ ${f(hi)}${unit}`
  }
  const eccName = lift === 'deadlift' ? '내리는 속도' : '하강 속도'
  const eccTip = `내릴 때 ${STANDARDS.minEccSec}~2초에 걸쳐 천천히 조절하세요.`
  const outsideBand = (x: number, band: number) => Math.abs(x) > band

  if (lift === 'squat') {
    perRep('depth', '하강 깊이 (무릎 각도)', reps.map(r => r.peak), range('°'), `${STANDARDS.squatDepth}° 이하 (허벅지 수평)`,
      x => x > STANDARDS.squatDepth + 15, x => x > STANDARDS.squatDepth, '허벅지가 바닥과 수평이 될 때까지 앉으세요.')
    perRep('lean', '최저점 상체 기울기', spans.map(s => fromVertical(at(s.center)[j.hip], at(s.center)[j.shoulder])), range('°'),
      `${STANDARDS.squatLean}° 이하`, x => x > STANDARDS.squatLean + 10, x => x > STANDARDS.squatLean, '가슴을 세우고 엉덩이를 뒤로 빼며 앉으세요.')
    perRep('lockout', '일어선 뒤 무릎 펴짐', spans.map(s => (s.leaveEnd === null ? null : angleAt(at(s.leaveEnd)[j.hip], at(s.leaveEnd)[j.knee], at(s.leaveEnd)[j.ankle]))),
      range('°'), `${STANDARDS.lockKnee}° 이상`, x => x < STANDARDS.lockKnee - 15, x => x < STANDARDS.lockKnee, '맨 위에서 무릎과 엉덩이를 끝까지 펴세요.')
    perRep('path', '바 위치 (어깨 ↔ 발 중앙)', spans.map(s => cm(at(s.center)[j.shoulder].x - midFoot(at(s.center), j))), range('cm'),
      `±${STANDARDS.barDrift * 2}cm 안`, x => outsideBand(x, STANDARDS.barDrift * 3), x => outsideBand(x, STANDARDS.barDrift * 2), '바가 발 중앙 위에서 오르내리게 하세요.')
    const heel0 = median(P.slice(0, Math.max(3, Math.floor(P.length / 10))).map(p => p[j.heel].y))
    perRep('heel', '발뒤꿈치 들림', spans.map(s => cm(heel0 - at(s.center)[j.heel].y)), range('cm', 1), '1.5cm 이하',
      x => x > 3, x => x > 1.5, '체중을 발 전체(뒤꿈치 쪽)에 두세요. 발목이 굳었으면 굽 있는 신발이 도움이 됩니다.')
  }

  if (lift === 'deadlift') {
    perRep('lockout', '락아웃 (엉덩이 각도)', reps.map(r => r.peak), range('°'), `${STANDARDS.deadLock}° 이상`,
      x => x < STANDARDS.deadLock - 15, x => x < STANDARDS.deadLock, '맨 위에서 엉덩이를 끝까지 밀어 몸을 곧게 세우세요.')
    perRep('lockKnee', '락아웃 (무릎 각도)', spans.map(s => angleAt(at(s.center)[j.hip], at(s.center)[j.knee], at(s.center)[j.ankle])), range('°'),
      `${STANDARDS.lockKnee}° 이상`, x => x < STANDARDS.lockKnee - 15, x => x < STANDARDS.lockKnee, '맨 위에서 무릎도 다 펴세요.')
    perRep('hyper', '락아웃 뒤로 젖힘', spans.map(s => topWindowMax(s, i => leanBack(at(i), j))), range('°'), `${STANDARDS.deadLean}° 미만`,
      x => x > STANDARDS.deadLean + 5, x => x >= STANDARDS.deadLean, '맨 위에서 허리를 뒤로 젖히지 말고 곧게 서서 끝내세요.')
    perRep('path', '바 경로 (손목 ↔ 발 중앙)', spans.map(s => {
      const c = conRange(s)
      if (!c) return null
      let worst = 0
      for (let i = c[0]; i <= c[1]; i++) {
        const d = cm(at(i)[j.wrist].x - midFoot(at(i), j))
        if (Math.abs(d) > Math.abs(worst)) worst = d
      }
      return worst
    }), range('cm'), `±${STANDARDS.barDrift}cm 안`, x => outsideBand(x, STANDARDS.barDrift * 2), x => outsideBand(x, STANDARDS.barDrift),
      '바를 몸(정강이·허벅지)에 붙여 발 중앙 위로 수직으로 끌어올리세요.')
    perRep('hips', '엉덩이 먼저 뜸', spans.map(s => {
      const c = conRange(s)
      if (!c || c[1] - c[0] < 3) return null
      const m = c[0] + Math.max(1, Math.floor((c[1] - c[0]) * 0.3))
      const hipRise = at(c[0])[j.hip].y - at(m)[j.hip].y
      const shRise = at(c[0])[j.shoulder].y - at(m)[j.shoulder].y
      return hipRise <= 0 ? 0 : hipRise / Math.max(shRise, 1)
    }), (lo, hi) => `어깨 대비 ${r1(lo)} ~ ${r1(hi)}배`, '1.5배 이하', x => x > 2.2, x => x > 1.5,
      '바닥에서 뗄 때 엉덩이와 어깨가 같이 올라오게, 다리로 바닥을 미세요.')
    perRep('setup', '시작 자세 상체 각도', spans.map(s => fromVertical(at(s.approachStart)[j.hip], at(s.approachStart)[j.shoulder])), range('°'),
      '참고 (보통 45~70°)', () => false, x => x < 30 || x > 80, '시작할 때 어깨가 바 바로 위나 조금 앞에 오게 하세요.')
  }

  if (lift === 'bench') {
    perRep('depth', '가동범위 (최저점 팔꿈치)', reps.map(r => r.peak), range('°'), `${STANDARDS.benchBottom}° 이하`,
      x => x > STANDARDS.benchBottom + 20, x => x > STANDARDS.benchBottom, '바가 가슴에 닿을 때까지 내리세요.')
    perRep('lockout', '락아웃 (팔꿈치)', spans.map(s => (s.leaveEnd === null ? null : angleAt(at(s.leaveEnd)[j.shoulder], at(s.leaveEnd)[j.elbow], at(s.leaveEnd)[j.wrist]))),
      range('°'), `${STANDARDS.benchLock}° 이상`, x => x < STANDARDS.benchLock - 15, x => x < STANDARDS.benchLock, '맨 위에서 팔을 끝까지 펴세요.')
    perRep('forearm', '최저점 전완 수직', spans.map(s => fromVertical(at(s.center)[j.elbow], at(s.center)[j.wrist])), range('°'),
      `${STANDARDS.forearm}° 이하`, x => x > STANDARDS.forearm + 10, x => x > STANDARDS.forearm, '바닥에서 손목이 팔꿈치 바로 위에 오게 바를 내리는 위치를 맞추세요.')
    const hip0 = median(P.slice(0, Math.max(3, Math.floor(P.length / 10))).map(p => p[j.hip].y))
    perRep('hips', '엉덩이 들림', spans.map(s => {
      const c = conRange(s)
      if (!c) return null
      let worst = 0
      for (let i = c[0]; i <= c[1]; i++) worst = Math.max(worst, cm(hip0 - at(i)[j.hip].y))
      return worst
    }), range('cm', 1), '2cm 이하', x => x > 4, x => x > 2, '밀 때 엉덩이를 벤치에 붙여 두세요.')
  }

  if (lift === 'ohp') {
    perRep('lockout', '락아웃 (팔꿈치)', reps.map(r => r.peak), range('°'), `${STANDARDS.ohpLock}° 이상`,
      x => x < STANDARDS.ohpLock - 15, x => x < STANDARDS.ohpLock, '머리 위에서 팔을 끝까지 펴세요.')
    perRep('arm', '최상단 팔 수직', spans.map(s => fromVertical(at(s.center)[j.shoulder], at(s.center)[j.wrist])), range('°'),
      `${STANDARDS.ohpArm}° 이하`, x => x > STANDARDS.ohpArm + 10, x => x > STANDARDS.ohpArm, '맨 위에서 바가 어깨·발 중앙 바로 위에 오게, 머리를 살짝 앞으로 넣으세요.')
    perRep('lean', '최상단 허리 젖힘', spans.map(s => topWindowMax(s, i => leanBack(at(i), j))), range('°'), `${STANDARDS.ohpLean}° 미만`,
      x => x > STANDARDS.ohpLean + 5, x => x >= STANDARDS.ohpLean, '엉덩이와 배에 힘을 주고 허리를 젖히지 마세요.')
    perRep('knees', '무릎 반동', spans.map(s => {
      const c = conRange(s)
      if (!c) return null
      let low = 180
      for (let i = Math.max(0, c[0] - 3); i <= c[1]; i++) low = Math.min(low, angleAt(at(i)[j.hip], at(i)[j.knee], at(i)[j.ankle]))
      return 180 - low
    }), (lo, hi) => (r0(lo) === r0(hi) ? `${r0(lo)}° 굽힘` : `${r0(lo)} ~ ${r0(hi)}° 굽힘`), '10° 이하', x => x > 20, x => x > 10,
      '무릎 반동 없이 팔과 어깨로만 밀어 올리세요 (반동을 쓰면 푸시 프레스입니다).')
  }

  perRep('ecc', eccName, reps.map(r => r.eccSec), range('초', 1), `${STANDARDS.minEccSec}초 이상`,
    x => x < STANDARDS.minEccSec * 0.6, x => x < STANDARDS.minEccSec, eccTip)

  // 올리는 속도: 첫 반복 대비 마지막 반복이 얼마나 느려졌나 (피로)
  const speeds = reps.map(r => r.conSpeed).filter((x): x is number => x !== null && x > 0)
  if (speeds.length >= 2) {
    const loss = Math.max(0, Math.round((1 - speeds[speeds.length - 1] / speeds[0]) * 100))
    checks.push({
      id: 'speed', name: '상승 속도 변화', value: `${speeds[0]} → ${speeds[speeds.length - 1]} m/s (${loss}% 감소)`,
      standard: `참고 (${STANDARDS.speedLoss}% 넘게 줄면 지친 것)`, status: loss > STANDARDS.speedLoss ? 'note' : 'good',
      tip: loss > STANDARDS.speedLoss ? '후반에 속도가 많이 떨어졌습니다. 세트를 여기서 끝내거나 무게를 조금 낮춰 보세요.' : undefined,
    })
  }

  const score = r0(reps.reduce((a, r) => a + r.score, 0) / reps.length)
  return { lift, side, reps, checks, score, series, warnings, jointName: spec.jointName }
}

/** 발 중앙 x (뒤꿈치와 발끝 사이) */
function midFoot(p: Pt[], j: Joints): number {
  return (p[j.heel].x + p[j.toe].x) / 2
}

/** 상체가 뒤로 젖혀진 각도. 어깨가 엉덩이보다 뒤(발끝 반대쪽)에 있을 때만 잰다 */
function leanBack(p: Pt[], j: Joints): number {
  const forward = Math.sign(p[j.toe].x - p[j.heel].x) || 1
  const behind = (p[j.shoulder].x - p[j.hip].x) * forward < 0
  return behind ? fromVertical(p[j.hip], p[j.shoulder]) : 0
}

/** 종목 id로 분석 종류를 고른다. 해당 없으면 null */
export function liftFor(exerciseId: string, name = ''): Lift | null {
  const id = exerciseId.toLowerCase()
  if (/bench_press|벤치프레스/.test(id) || /벤치프레스/.test(name)) return 'bench'
  if (/deadlift/.test(id) || /데드리프트/.test(name)) return 'deadlift'
  if (/squat/.test(id) || /스쿼트/.test(name)) return 'squat'
  if (/military_press|shoulder_press|overhead_press/.test(id) || /오버헤드프레스|밀리터리프레스|숄더프레스/.test(name)) return 'ohp'
  return null
}
