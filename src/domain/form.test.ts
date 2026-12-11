import { describe, expect, it } from 'vitest'
import { cycle, film, FPS, mix, P, standing, type Pose } from '@/test/poseFixtures'
import { analyzeForm, angleAt, findReps, fromVertical, liftFor, type PoseFrame } from './form'


describe('기하', () => {
  it('세 점의 각도와 세로 기준 각도', () => {
    expect(angleAt(P(0, 0), P(0, 10), P(10, 10))).toBeCloseTo(90)
    expect(fromVertical(P(0, 10), P(0, 0))).toBeCloseTo(0)
    expect(fromVertical(P(0, 10), P(10, 0))).toBeCloseTo(45)
  })
  it('흔들림이 작으면 반복이 아니다', () => {
    expect(findReps([170, 168, 165, 167, 170, 166, 169])).toEqual([])
  })
})

describe('스쿼트', () => {
  const squat = (depth: number, lean?: number) => (k: number): Pose =>
    ({ knee: mix(176, depth, k), lean: mix(5, lean ?? 0, k), balance: lean === undefined, shoulderAngle: 40, elbow: 40 })

  it('3회를 세고, 깊이·하강 시간·상체 기울기를 잰다', () => {
    const r = analyzeForm(film(3, squat(85), 1.6, 1.0), 'squat')
    expect(r.side).toBe('left')
    expect(r.reps).toHaveLength(3)
    expect(r.reps[0].peak).toBeGreaterThanOrEqual(84)
    expect(r.reps[0].peak).toBeLessThanOrEqual(88)
    expect(r.reps[0].eccSec!).toBeGreaterThan(1.2)
    expect(r.reps[0].eccSec!).toBeLessThan(1.8)
    expect(r.checks.find(c => c.id === 'depth')?.status).toBe('good')
    expect(r.checks.find(c => c.id === 'ecc')?.status).toBe('good')
    expect(r.checks.find(c => c.id === 'lean')?.status).toBe('good')
    expect(r.checks.find(c => c.id === 'path')?.status).toBe('good')
    expect(r.score).toBeGreaterThanOrEqual(90)
    expect(r.warnings).toEqual([])
  })

  it('얕게 빨리 앉으면 깊이와 하강 속도를 고칠 점으로', () => {
    const r = analyzeForm(film(2, squat(125), 0.4, 0.6), 'squat')
    expect(r.reps).toHaveLength(2)
    expect(r.checks.find(c => c.id === 'depth')).toMatchObject({ status: 'fix', standard: '100° 이하 (허벅지 수평)' })
    expect(r.checks.find(c => c.id === 'ecc')?.status).toBe('fix')
    expect(r.reps[0].issues).toContain('하강 깊이 (무릎 각도)')
    expect(r.score).toBeLessThan(70)
  })

  it('상체가 많이 숙여지면 알린다', () => {
    const r = analyzeForm(film(2, squat(85, 70), 1.5, 1), 'squat')
    expect(r.checks.find(c => c.id === 'lean')?.status).toBe('fix')
  })
})

describe('데드리프트', () => {
  // 바닥(엉덩이 굽힘)에서 시작해 섰다가 다시 내린다: k=0 바닥, k=1 락아웃
  const dead = (lockLean: number, wristDx = 0) => (k: number, rep: number): Pose => ({
    knee: mix(115, 178, k),
    lean: mix(60, lockLean, k),
    shoulderAngle: mix(25, 0, k),
    elbow: 178,
    wristDx: rep === 0 ? 0 : wristDx * Math.sin(Math.PI * k),
  })
  it('3회 락아웃을 세고 젖힘이 없으면 좋음', () => {
    const r = analyzeForm(film(3, dead(0), 1.0, 1.4), 'deadlift')
    expect(r.reps).toHaveLength(3)
    expect(r.checks.find(c => c.id === 'hyper')?.status).toBe('good')
    expect(r.checks.find(c => c.id === 'lockKnee')?.status).toBe('good')
    // 올리는 시간이 내리는 시간보다 짧다 (k가 1로 가는 쪽이 올리기)
    expect(r.reps[0].conSec!).toBeLessThan(r.reps[0].eccSec!)
  })
  it('맨 위에서 뒤로 젖히면 고칠 점', () => {
    const r = analyzeForm(film(2, dead(-18), 1.0, 1.4), 'deadlift')
    expect(r.checks.find(c => c.id === 'hyper')?.status).toBe('fix')
  })
})

describe('벤치프레스', () => {
  // 누워 있는 대신, 각도만 보는 항목이라 선 자세로 팔만 움직여도 같다
  const bench = (bottom: number) => (k: number): Pose => ({ knee: 176, lean: 0, shoulderAngle: 90, elbow: mix(170, bottom, k) })
  it('가슴까지 내리면 가동범위 좋음, 덜 내리면 고칠 점', () => {
    expect(analyzeForm(film(3, bench(80), 1.2, 0.9), 'bench').checks.find(c => c.id === 'depth')?.status).toBe('good')
    expect(analyzeForm(film(3, bench(125), 1.2, 0.9), 'bench').checks.find(c => c.id === 'depth')?.status).toBe('fix')
  })
})

describe('오버헤드프레스', () => {
  const ohp = (kneeDip: number) => (k: number): Pose => ({
    knee: 176 - kneeDip * Math.sin(Math.PI * Math.min(1, k * 2)), lean: 0, shoulderAngle: mix(30, 178, k), elbow: mix(60, 175, k),
  })
  it('반복을 세고 무릎 반동을 잡는다', () => {
    const clean = analyzeForm(film(3, ohp(0), 1.4, 1.0), 'ohp')
    expect(clean.reps).toHaveLength(3)
    expect(clean.checks.find(c => c.id === 'knees')?.status).toBe('good')
    expect(clean.checks.find(c => c.id === 'lockout')?.status).toBe('good')
    expect(analyzeForm(film(3, ohp(30), 1.4, 1.0), 'ohp').checks.find(c => c.id === 'knees')?.status).toBe('fix')
  })
})

describe('속도와 알림', () => {
  it('반복이 갈수록 느려지면 속도 감소를 보여 준다', () => {
    const frames: PoseFrame[] = []
    let t0 = 0
    for (const up of [0.8, 1.0, 1.4]) {
      const c = cycle(1.5, up, 0.6)
      for (let t = 0; t < c.dur; t += 1 / FPS) frames.push({ t: t0 + t, pts: standing({ knee: mix(176, 85, c(t)), lean: mix(5, 35, c(t)), shoulderAngle: 40, elbow: 40 }) })
      t0 += c.dur
    }
    for (let t = 0; t < 0.6; t += 1 / FPS) frames.push({ t: t0 + t, pts: standing({ knee: 176, lean: 5, shoulderAngle: 40, elbow: 40 }) })
    const r = analyzeForm(frames, 'squat')
    const speed = r.checks.find(c => c.id === 'speed')!
    expect(speed.status).toBe('note')
    expect(speed.value).toMatch(/% 감소/)
  })
  it('사람이 없으면 알린다', () => {
    const r = analyzeForm(Array.from({ length: 30 }, (_, i) => ({ t: i / 30, pts: null })), 'squat')
    expect(r.reps).toEqual([])
    expect(r.warnings[0]).toMatch(/찾지 못했/)
  })
})

it('종목 id·이름으로 분석 종류를 고른다', () => {
  expect(liftFor('Barbell_Squat')).toBe('squat')
  expect(liftFor('Barbell_Deadlift')).toBe('deadlift')
  expect(liftFor('Romanian_Deadlift')).toBe('deadlift')
  expect(liftFor('Barbell_Bench_Press_-_Medium_Grip')).toBe('bench')
  expect(liftFor('Standing_Military_Press')).toBe('ohp')
  expect(liftFor('custom-1', '오버헤드프레스')).toBe('ohp')
  expect(liftFor('Dumbbell_Flyes')).toBeNull()
})
