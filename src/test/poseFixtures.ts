/** 자세 분석 테스트용: 옆에서 본 막대 사람을 정해 둔 각도로 움직인 프레임 */
import type { PoseFrame, Pt } from '@/domain/form'

export const FPS = 30
const rad = (d: number) => (d * Math.PI) / 180
export const P = (x: number, y: number, v = 0.95): Pt => ({ x, y, v })

/** 옆에서 본 사람 (오른쪽을 본다, 화면 y는 아래로). 왼쪽 관절을 잘 보이게, 오른쪽은 흐리게 */
export interface Pose {
  knee: number // 무릎 각도
  lean: number // 상체가 세로에서 앞으로 기운 각도 (음수면 뒤로)
  /** true면 lean 대신 어깨가 발 중앙 위에 오게 상체를 기울인다 (스쿼트 균형) */
  balance?: boolean
  shoulderAngle: number // 몸통에서 위팔이 벌어진 각도 (앞쪽)
  elbow: number // 팔꿈치 각도
  heelLift?: number
  wristDx?: number // 손목을 이만큼 앞으로 옮긴다 (픽셀)
}
const SHIN = 220
const THIGH = 220
const TORSO = 280
const UPPER = 150
const FORE = 140

export function standing(p: Pose): Pt[] {
  const ankle = P(300, 900 - (p.heelLift ?? 0))
  const a = rad((180 - p.knee) * 0.45)
  const knee = P(ankle.x + SHIN * Math.sin(a), ankle.y - SHIN * Math.cos(a))
  const b = rad(180 - p.knee) - a
  const hip = P(knee.x - THIGH * Math.sin(b), knee.y - THIGH * Math.cos(b))
  const midX = (ankle.x - 25 + ankle.x + 70) / 2
  const l = p.balance ? Math.asin(Math.max(-1, Math.min(1, (midX - hip.x) / TORSO))) : rad(p.lean)
  const shoulder = P(hip.x + TORSO * Math.sin(l), hip.y - TORSO * Math.cos(l))
  // 위팔: 몸통 방향(위)에서 shoulderAngle만큼 앞으로 돌린 반대 방향 = 아래로 늘어진 상태가 0
  const u = l + Math.PI - rad(p.shoulderAngle)
  const elbow = P(shoulder.x + UPPER * Math.sin(u), shoulder.y - UPPER * Math.cos(u))
  const f = u + rad(180 - p.elbow)
  const wrist = P(elbow.x + FORE * Math.sin(f) + (p.wristDx ?? 0), elbow.y - FORE * Math.cos(f))
  const heel = P(ankle.x - 25, ankle.y + 20 + (p.heelLift ?? 0) * 0)
  const toe = P(ankle.x + 70, 925)
  const pts: Pt[] = Array.from({ length: 33 }, () => P(hip.x, hip.y, 0.2))
  const set = (i: number, q: Pt) => {
    pts[i] = q
    pts[i + 1] = { ...q, x: q.x + 8, v: 0.3 }
  }
  set(11, shoulder); set(13, elbow); set(15, wrist); set(23, hip); set(25, knee); set(27, ankle); set(29, heel); set(31, toe)
  return pts
}

/** 0→1→0을 cos로 부드럽게. 각 구간 초 */
export function cycle(down: number, up: number, hold: number): ((t: number) => number) & { dur: number } {
  const f = (t: number) => {
    if (t < hold) return 0
    t -= hold
    if (t < down) return (1 - Math.cos((Math.PI * t) / down)) / 2
    t -= down
    if (t < up) return (1 + Math.cos((Math.PI * t) / up)) / 2
    return 0
  }
  return Object.assign(f, { dur: hold + down + up })
}

export function film(reps: number, poseAt: (k: number, rep: number) => Pose, down: number, up: number, hold = 0.6): PoseFrame[] {
  const frames: PoseFrame[] = []
  let t0 = 0
  for (let r = 0; r < reps; r++) {
    const c = cycle(down, up, hold)
    for (let t = 0; t < c.dur; t += 1 / FPS) frames.push({ t: t0 + t, pts: standing(poseAt(c(t), r)) })
    t0 += c.dur
  }
  for (let t = 0; t < hold; t += 1 / FPS) frames.push({ t: t0 + t, pts: standing(poseAt(0, reps - 1)) })
  return frames
}

export const mix = (a: number, b: number, k: number) => a + (b - a) * k
