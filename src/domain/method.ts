import type { MethodConfig, MethodId, SessionItem, SetEntry, SetKind } from './types'

export const METHOD_IDS: MethodId[] = ['top_backoff', 'straight', 'drop', 'pyramid', 'five_by_five', 'rest_pause']

export const METHOD_NAMES: Record<MethodId, string> = {
  top_backoff: '탑세트 + 백오프',
  straight: '기본 세트',
  drop: '드랍세트',
  pyramid: '피라미드',
  five_by_five: '5×5',
  rest_pause: '레스트-포즈',
}

export const KIND_NAMES: Record<SetKind, string> = {
  warmup: '워밍업', top: '탑세트', backoff: '백오프', drop: '드랍', rest_pause: '레스트-포즈',
}

export const DEFAULT_METHOD_CONFIG: MethodConfig = {
  topMin: 4, topMax: 8, backoffSets: 2, backoffReps: 8, backoffPct: 72, warmup: true,
  sets: 3, repMin: 8, repMax: 12, dropPct: 20, drops: 2, rpTarget: 20, step: null,
}

const PYRAMID = [
  { pct: 0.7, reps: 12 },
  { pct: 0.8, reps: 10 },
  { pct: 0.9, reps: 8 },
  { pct: 1, reps: 6 },
]
const WARMUPS = [
  { pct: 0.5, reps: 8 },
  { pct: 0.7, reps: 5 },
]

export function roundToStep(weight: number, step: number): number {
  if (!(step > 0)) return Math.round(weight * 100) / 100
  return Math.round((Math.round(weight / step) * step) * 100) / 100
}

/** 추정 1회 최대 무게 (Epley 식). 평균적인 추정이라 사람과 종목에 따라 다르다 */
export function e1rm(weight: number, reps: number): number {
  return reps <= 1 ? weight : weight * (1 + reps / 30)
}

/** 탑세트 기록에서 백오프 무게를 구한다: 추정 1회 최대 무게의 backoffPct% */
export function backoffWeight(topWeight: number, topReps: number, config: MethodConfig, step: number): number {
  return roundToStep((e1rm(topWeight, topReps) * config.backoffPct) / 100, step)
}

/** 완료한 세트 중 워밍업을 뺀 것. 통계와 최고 기록은 이것만 본다 */
export function workingSets(sets: SetEntry[]): SetEntry[] {
  return sets.filter(s => s.done && s.kind !== 'warmup')
}

/** 탑세트: 탑으로 표시한 세트, 없으면 가장 무거운 세트 */
function topSetOf(item: SessionItem): SetEntry | undefined {
  const sets = workingSets(item.sets)
  return sets.find(s => s.kind === 'top') ?? [...sets].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0]
}

/** 드랍·레스트-포즈로 이어 한 세트를 뺀 본 세트 */
const mainSets = (item: SessionItem) => workingSets(item.sets).filter(s => s.kind !== 'drop' && s.kind !== 'rest_pause')
const heaviest = (sets: SetEntry[]) => Math.max(0, ...sets.map(s => s.weight ?? 0))
const repsOf = (s: SetEntry) => s.reps ?? 0
const kg = (n: number) => `${Math.round(n * 100) / 100}kg`

export interface Recommendation {
  action: 'first' | 'up' | 'keep' | 'down'
  /** 추천하는 기준 무게(탑세트 또는 본 세트). 기록이 없으면 null */
  weight: number | null
  reason: string
}

/** 한 번의 기록이 기준을 채웠는지(up), 아래쪽도 못 채웠는지(weak), 그 사이인지 */
interface Verdict {
  weight: number
  met: boolean
  weak: boolean
  /** 화면에 보여 줄 지난 기록 요약과 목표 */
  did: string
  goal: string
  floor: string
}

function judge(method: MethodId, c: MethodConfig, item: SessionItem): Verdict | null {
  const sets = method === 'top_backoff' || method === 'pyramid' ? workingSets(item.sets) : mainSets(item)
  if (sets.length === 0) return null
  if (method === 'top_backoff') {
    const top = topSetOf(item)!
    const w = top.weight ?? 0
    return {
      weight: w, met: repsOf(top) >= c.topMax, weak: repsOf(top) < c.topMin,
      did: `탑세트 ${kg(w)} × ${repsOf(top)}회`, goal: `${c.topMax}회`, floor: `탑세트가 ${c.topMin}회에 못 미쳐서`,
    }
  }
  if (method === 'pyramid') {
    const top = [...sets].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0]
    const target = PYRAMID[PYRAMID.length - 1].reps
    return {
      weight: top.weight ?? 0, met: repsOf(top) >= target, weak: repsOf(top) < target - 2,
      did: `가장 무거운 세트 ${kg(top.weight ?? 0)} × ${repsOf(top)}회`, goal: `${target}회`, floor: `가장 무거운 세트가 ${target - 2}회에 못 미쳐서`,
    }
  }
  const w = heaviest(sets)
  const list = sets.map(repsOf).join('·')
  if (method === 'rest_pause') {
    const total = workingSets(item.sets).reduce((a, s) => a + repsOf(s), 0)
    return {
      weight: w, met: total >= c.rpTarget, weak: total < c.rpTarget * 0.75,
      did: `${kg(w)}로 합계 ${total}회`, goal: `합계 ${c.rpTarget}회`, floor: `합계가 ${Math.ceil(c.rpTarget * 0.75)}회에 못 미쳐서`,
    }
  }
  if (method === 'five_by_five') {
    return {
      weight: w, met: sets.length >= 5 && sets.every(s => repsOf(s) >= 5), weak: sets.some(s => repsOf(s) < 4),
      did: `${kg(w)} × ${list}회`, goal: '5세트 모두 5회', floor: '4회에 못 미친 세트가 있어서',
    }
  }
  return {
    weight: w, met: sets.every(s => repsOf(s) >= c.repMax), weak: sets.some(s => repsOf(s) < c.repMin),
    did: `${kg(w)} × ${list}회`, goal: `모든 세트 ${c.repMax}회`, floor: `${c.repMin}회에 못 미친 세트가 있어서`,
  }
}

/**
 * 다음에 쓸 무게를 제안한다. history는 그 종목의 끝낸 기록, 최근 것이 먼저.
 * 기준을 채우면 올리고, 두 번 연속 아래쪽도 못 채우면 내리고, 그 밖에는 유지한다.
 */
export function recommend(method: MethodId, config: MethodConfig, history: SessionItem[], step: number): Recommendation {
  const [last, before] = history.map(h => judge(method, config, h)).filter((v): v is Verdict => v !== null)
  if (!last) {
    return { action: 'first', weight: null, reason: '처음 하는 종목이라 추천할 기록이 없습니다. 탑세트 무게를 넣어 주세요.' }
  }
  if (last.met) {
    return { action: 'up', weight: roundToStep(last.weight + step, step), reason: `지난번 ${last.did}로 목표(${last.goal})를 채워서 ${kg(step)} 올립니다.` }
  }
  if (last.weak && before?.weak) {
    return { action: 'down', weight: Math.max(0, roundToStep(last.weight - step, step)), reason: `두 번 연속 ${last.floor} ${kg(step)} 내립니다.` }
  }
  return { action: 'keep', weight: last.weight, reason: `지난번 ${last.did}. ${last.goal}를 채울 때까지 같은 무게로 횟수를 늘립니다.` }
}

const make = (weight: number, reps: number, kind?: SetKind): SetEntry => ({
  weight, reps, sec: null, km: null, done: false, ...(kind ? { kind } : {}),
})

/** 운동법대로 세트를 짠다. weight는 탑세트(또는 본 세트) 무게 */
export function buildSets(method: MethodId, c: MethodConfig, weight: number, step: number): SetEntry[] {
  const at = (pct: number) => roundToStep(weight * pct, step)
  const warmups = c.warmup && weight > 0 ? WARMUPS.map(w => make(at(w.pct), w.reps, 'warmup')) : []
  switch (method) {
    case 'top_backoff': {
      const back = backoffWeight(weight, c.topMax, c, step)
      return [...warmups, make(weight, c.topMax, 'top'), ...Array.from({ length: c.backoffSets }, () => make(back, c.backoffReps, 'backoff'))]
    }
    case 'drop': {
      const drops = Array.from({ length: c.drops }, (_, i) => make(at((1 - c.dropPct / 100) ** (i + 1)), c.repMax, 'drop'))
      return [...Array.from({ length: Math.max(1, c.sets - 1) }, () => make(weight, c.repMax)), ...drops]
    }
    case 'pyramid':
      return PYRAMID.map(p => make(at(p.pct), p.reps))
    case 'five_by_five':
      return Array.from({ length: 5 }, () => make(weight, 5))
    case 'rest_pause':
      return [make(weight, c.repMax), make(weight, Math.round(c.repMax / 3), 'rest_pause'), make(weight, Math.round(c.repMax / 3), 'rest_pause')]
    default:
      return Array.from({ length: c.sets }, () => make(weight, c.repMax))
  }
}
