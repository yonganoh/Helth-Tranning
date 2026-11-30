import type { PartId, Stretch } from './types'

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
export function pickStretches(all: Stretch[], parts: PartId[], when: 'pre' | 'post', perPart: number): Stretch[] {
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
  for (const part of stretchPartsOf(parts)) {
    const own = add(of(part), perPart)
    const fallback = FALLBACK[part]
    if (own > 0 && own < MIN_PER_PART && fallback) add(of(fallback), MIN_PER_PART - own)
  }
  return out
}
