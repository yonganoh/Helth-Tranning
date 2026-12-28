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
  // 횟수가 많으면 추정값이 탑세트 무게를 넘으므로, 탑세트보다 무겁게는 주지 않는다
  return Math.min(topWeight, roundToStep((e1rm(topWeight, topReps) * config.backoffPct) / 100, step))
}

/** 완료한 세트 중 워밍업을 뺀 것. 통계와 최고 기록은 이것만 본다 */
export function workingSets(sets: SetEntry[]): SetEntry[] {
  return sets.filter(s => s.done && s.kind !== 'warmup')
}

/** 드랍·레스트-포즈로 이어 한 세트를 뺀 본 세트 */
const mainSets = (item: SessionItem) => workingSets(item.sets).filter(s => s.kind !== 'drop' && s.kind !== 'rest_pause')
const heaviest = (sets: SetEntry[]) => Math.max(0, ...sets.map(s => s.weight ?? 0))
const repsOf = (s: SetEntry) => s.reps ?? 0
const kg = (n: number) => `${Math.round(n * 100) / 100}kg`

export interface Recommendation {
  /** first: 기록 없음, estimate: 다른 운동법 기록에서 환산, up·keep·down: 같은 운동법 기록으로 판단 */
  action: 'first' | 'estimate' | 'up' | 'keep' | 'down'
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
    // 탑세트를 건너뛴 날(백오프만 한 날)은 판단하지 않는다
    const top = sets.find(x => x.kind === 'top')
    if (!top) return null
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

/** 운동법을 처음 쓸 때, 다른 방식의 기록에서 무게를 환산하려고 잡는 횟수 (그만큼 할 수 있는 무게를 구한다) */
function estimateReps(method: MethodId, c: MethodConfig): number {
  if (method === 'top_backoff') return (c.topMin + c.topMax) / 2
  if (method === 'five_by_five' || method === 'pyramid') return 7
  if (method === 'rest_pause') return c.repMax
  return (c.repMin + c.repMax) / 2
}

/**
 * 다음에 쓸 무게를 제안한다. history는 그 종목의 끝낸 기록, 최근 것이 먼저.
 * 같은 운동법으로 한 기록만 판단에 쓴다. 기준을 채우면 올리고, 같은 무게에서 두 번 연속 아래쪽도 못 채우면 내리고,
 * 그 밖에는 유지한다. 같은 운동법 기록이 없으면 다른 방식의 기록에서 환산한다.
 */
export function recommend(method: MethodId, config: MethodConfig, history: SessionItem[], step: number): Recommendation {
  // 메인이 아니던 날의 기록에는 운동법이 없다. 보통 세트로 한 것이므로 기본 세트로 본다
  const same = history.filter(h => (h.method ?? 'straight') === method)
  const [last, before] = same.map(h => judge(method, config, h)).filter((v): v is Verdict => v !== null)
  if (!last) {
    const best = history
      .flatMap(h => workingSets(h.sets))
      .filter(x => (x.weight ?? 0) > 0 && repsOf(x) > 0)
      .sort((a, b) => e1rm(b.weight ?? 0, repsOf(b)) - e1rm(a.weight ?? 0, repsOf(a)))[0]
    if (!best) {
      const what = method === 'top_backoff' ? '탑세트 무게' : '무게'
      return { action: 'first', weight: null, reason: `처음 하는 종목이라 추천할 기록이 없습니다. ${what}를 넣어 주세요.` }
    }
    const w = best.weight ?? 0
    const weight = roundToStep(e1rm(w, repsOf(best)) / (1 + estimateReps(method, config) / 30), step)
    return { action: 'estimate', weight, reason: `${METHOD_NAMES[method]}로 한 기록이 없어, 지난 기록 ${kg(w)} × ${repsOf(best)}회에서 환산했습니다.` }
  }
  if (last.met) {
    return { action: 'up', weight: roundToStep(last.weight + step, step), reason: `지난번 ${last.did}로 목표(${last.goal})를 채워서 ${kg(step)} 올립니다.` }
  }
  // 같은 무게에서 두 번 연속 못 채웠을 때만 내린다. 이미 낮춘 뒤라면 한 번 더 지켜본다
  if (last.weak && before?.weak && before.weight === last.weight) {
    return { action: 'down', weight: Math.max(step, roundToStep(last.weight - step, step)), reason: `두 번 연속 ${last.floor} ${kg(step)} 내립니다.` }
  }
  return { action: 'keep', weight: last.weight, reason: `지난번 ${last.did}. ${last.goal}를 채울 때까지 같은 무게로 횟수를 늘립니다.` }
}

const make = (weight: number, reps: number, kind?: SetKind): SetEntry => ({
  weight, reps, sec: null, km: null, done: false, ...(kind ? { kind } : {}),
})

/** 운동법대로 세트를 짠다. weight는 탑세트(또는 본 세트) 무게. 탑세트 + 백오프는 쉬는 시간도 자동이다 (big: 데드·스쿼트) */
export function buildSets(method: MethodId, c: MethodConfig, weight: number, step: number, big = false): SetEntry[] {
  const at = (pct: number) => roundToStep(weight * pct, step)
  const warmups = c.warmup && weight > 0 ? WARMUPS.map(w => make(at(w.pct), w.reps, 'warmup')) : []
  switch (method) {
    case 'top_backoff': {
      const back = backoffWeight(weight, c.topMax, c, step)
      const restAuto = big ? ('big' as const) : ('normal' as const)
      return [...warmups, make(weight, c.topMax, 'top'), ...Array.from({ length: c.backoffSets }, () => ({ ...make(back, c.backoffReps, 'backoff'), auto: true }))]
        .map(x => ({ ...x, restAuto }))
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

/** 앱이 계산해 둔(손대지 않은) 남은 백오프 무게를 탑세트에 적힌 무게·횟수에 맞춘다. 탑세트를 하기 전에도 무게를 고치면 따라온다 */
export function syncBackoffs(sets: SetEntry[], config: MethodConfig, step: number): SetEntry[] {
  const top = sets.find(x => x.kind === 'top')
  if (!top || !((top.weight ?? 0) > 0) || !((top.reps ?? 0) > 0)) return sets
  const back = backoffWeight(top.weight ?? 0, top.reps ?? 0, config, step)
  return sets.map(x => (x.kind === 'backoff' && x.auto && !x.done ? { ...x, weight: back } : x))
}
