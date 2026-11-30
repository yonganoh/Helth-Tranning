export type Sex = 'male' | 'female'
export type Goal = 'lose' | 'keep' | 'gain'

export interface DietProfile {
  sex: Sex
  age: number
  height: number
  /** 비어 있으면 신체 탭의 최근 몸무게를 쓴다 */
  weight: number | null
  /** 0: 거의 앉아서 생활 ~ 4: 매우 활동적 */
  activity: 0 | 1 | 2 | 3 | 4
  goal: Goal
}

export interface Target {
  kcal: number
  carb: number
  prot: number
  fat: number
}

/** 직접 적은 목표. 비운 칸(null)은 자동 계산값을 쓴다 */
export type ManualTarget = { [K in keyof Target]: number | null }

export const ACTIVITY_LABELS = ['거의 앉아서 생활', '가벼운 활동 (주 1~2회 운동)', '주 3~5회 운동', '주 6~7회 운동', '매우 활동적 (운동 + 육체노동)']
export const GOAL_LABELS: Record<Goal, string> = { lose: '감량', keep: '유지', gain: '증량' }

const FACTORS = [1.2, 1.375, 1.55, 1.725, 1.9]
const GOAL_KCAL: Record<Goal, number> = { lose: -500, keep: 0, gain: 300 }

/**
 * 자동 계산(제안). 기초대사량은 Mifflin-St Jeor 식, 활동 계수를 곱하고 목표에 따라 더하거나 뺀다.
 * 단백질은 몸무게 1kg당 1.6g(감량·증량 2.0g), 지방은 칼로리의 25%, 나머지는 탄수화물이다. 일반적인 추정이다.
 */
export function suggestTarget(p: DietProfile): Target | null {
  const w = p.weight
  if (!w || w < 20 || w > 400 || p.age < 10 || p.age > 110 || p.height < 100 || p.height > 250) return null
  const bmr = 10 * w + 6.25 * p.height - 5 * p.age + (p.sex === 'male' ? 5 : -161)
  const kcal = Math.round((bmr * FACTORS[p.activity] + GOAL_KCAL[p.goal]) / 10) * 10
  const prot = Math.round(w * (p.goal === 'keep' ? 1.6 : 2.0))
  const fat = Math.round((kcal * 0.25) / 9)
  const carb = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4))
  return { kcal, prot, fat, carb }
}

/** 실제로 쓰는 목표: 직접 적은 칸이 먼저, 나머지는 자동 계산. 둘 다 없으면 null */
export function effectiveTarget(profile: DietProfile | null, manual: ManualTarget): { [K in keyof Target]: number | null } | null {
  const base = profile ? suggestTarget(profile) : null
  // 칼로리만 직접 정했으면, 지방(25%)과 탄수화물을 그 칼로리에 맞춰 다시 나눈다 (단백질은 몸무게 기준 그대로)
  const s = base && manual.kcal !== null
    ? { ...base, kcal: manual.kcal, fat: Math.round((manual.kcal * 0.25) / 9), carb: Math.max(0, Math.round((manual.kcal - base.prot * 4 - Math.round((manual.kcal * 0.25) / 9) * 9) / 4)) }
    : base
  const pick = (k: keyof Target) => manual[k] ?? s?.[k] ?? null
  const out = { kcal: pick('kcal'), prot: pick('prot'), fat: pick('fat'), carb: pick('carb') }
  return Object.values(out).every(v => v === null) ? null : out
}
