import type { Exercise, PartId, SessionItem, Stretch } from './types'

/** 동작이 적은 부위는 가까운 부위 동작으로 채운다 */
const FALLBACK: Partial<Record<PartId, PartId>> = { chest: 'shoulder', arm: 'shoulder' }
const MIN_PER_PART = 2

/** 유산소는 하체로 보고, 중복을 없앤다 */
export function stretchPartsOf(parts: PartId[]): PartId[] {
  const out: PartId[] = []
  for (const p of parts) {
    const part = p === 'cardio' ? 'leg' : p
    if (!out.includes(part)) out.push(part)
  }
  return out
}

/**
 * 운동 전(pre) 또는 후(post)에 보여 줄 스트레칭을 고른다.
 * 항상 보여 주는 동작이 맨 위, 그다음 그날 부위마다 perPart개까지. 직접 만든 동작, 흔한 동작 순서다.
 */
/** 근육마다 그날 얼마나 썼는지. 메인 종목의 주 근육이 가장 크다 */
export type MuscleFocus = Map<string, number>

/**
 * 그날 종목들의 근육 점수. 메인 종목: 주 근육 3, 보조 근육 1. 나머지 종목: 주 근육 2, 보조 근육 1.
 * 메인이 없으면 모든 종목을 같은 무게로 본다.
 */
export function muscleFocus(items: SessionItem[], exercises: Map<string, Exercise>): MuscleFocus {
  const focus: MuscleFocus = new Map()
  const add = (m: string, w: number) => focus.set(m, (focus.get(m) ?? 0) + w)
  for (const it of items) {
    const ex = exercises.get(it.exerciseId)
    if (!ex) continue
    for (const m of ex.primaryMuscles ?? []) add(m, it.main ? 3 : 2)
    for (const m of ex.secondaryMuscles ?? []) add(m, 1)
  }
  return focus
}

/** 동작의 주 근육을 그날 썼을 때만 점수를 준다. 보조 근육은 절반 */
function focusScore(s: Stretch, focus: MuscleFocus): number {
  const [first, ...rest] = s.muscles ?? []
  if (!first || !focus.has(first)) return 0
  return (focus.get(first) ?? 0) + rest.reduce((sum, m) => sum + (focus.get(m) ?? 0) / 2, 0)
}

export function pickStretches(all: Stretch[], parts: PartId[], when: 'pre' | 'post', perPart: number, focus?: MuscleFocus): Stretch[] {
  const usable = all.filter(s => !s.hidden && (s.when === when || s.when === 'both'))
  const byOrder = (a: Stretch, b: Stretch) => Number(b.custom) - Number(a.custom) || a.order - b.order
  const out: Stretch[] = usable.filter(s => s.pinned).sort(byOrder)
  const of = (part: PartId) => usable.filter(s => s.part === part && !s.pinned).sort(byOrder)
  const add = (list: Stretch[], limit: number) => {
    let added = 0
    for (const s of list) {
      if (added >= limit) break
      if (out.includes(s)) continue
      out.push(s)
      added++
    }
    return added
  }
  const partList = stretchPartsOf(parts)
  const pinnedCount = out.length
  // 그날 근육을 알면 그 근육을 늘리는 동작을 점수 순으로 먼저 고른다. 모자라면 아래 부위 기준으로 채운다
  if (focus && focus.size > 0) {
    const limit = perPart * Math.max(1, partList.length)
    const scored = usable
      .filter(s => !s.pinned)
      .map(s => ({ s, score: focusScore(s, focus) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || byOrder(a.s, b.s))
    add(scored.map(x => x.s), limit)
    if (out.length - pinnedCount >= limit) return out
    for (const part of partList) add(of(part), limit - (out.length - pinnedCount))
    return out
  }
  for (const part of partList) {
    const own = add(of(part), perPart)
    const fallback = FALLBACK[part]
    if (own > 0 && own < MIN_PER_PART && fallback) add(of(fallback), MIN_PER_PART - own)
  }
  return out
}
