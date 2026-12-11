import type { SessionItem } from './types'

/**
 * 슈퍼세트: 목록에서 붙어 있고 같은 superset 표시를 가진 종목들이 한 묶음이다.
 * 묶음 안에서는 1세트씩 번갈아 하고(A1 1세트 → A2 1세트 → 휴식 → A1 2세트 …), 쉬는 건 묶음의 한 바퀴가 끝난 뒤다.
 */

const newId = () => Math.random().toString(36).slice(2, 10)

/** i번 종목이 든 묶음의 [처음, 끝]. 묶음이 아니면 [i, i] */
export function groupOf(items: SessionItem[], i: number): [number, number] {
  const id = items[i]?.superset
  if (!id) return [i, i]
  let a = i
  let b = i
  while (a > 0 && items[a - 1].superset === id) a--
  while (b < items.length - 1 && items[b + 1].superset === id) b++
  return [a, b]
}

/**
 * 묶음 표시를 정리한다: 떨어진 같은 표시는 다른 묶음으로, 혼자 남은 표시는 지운다.
 * 종목을 옮기거나 지운 뒤 늘 부른다
 */
export function normalizeSupersets(items: SessionItem[]): SessionItem[] {
  const seen = new Set<string>()
  const out = items.map(it => ({ ...it }))
  for (let i = 0; i < out.length; ) {
    const id = out[i].superset
    if (!id) {
      i++
      continue
    }
    let b = i
    while (b + 1 < out.length && out[b + 1].superset === id) b++
    if (b === i) delete out[i].superset
    else if (seen.has(id)) {
      const fresh = newId()
      for (let k = i; k <= b; k++) out[k].superset = fresh
    }
    seen.add(id)
    i = b + 1
  }
  // 바뀐 게 없으면 원래 목록을 돌려준다
  return out.every((it, k) => it.superset === items[k].superset) ? items : out
}

/** i번 종목을 바로 아래 종목과 묶는다. 어느 쪽이 이미 묶음이면 그 묶음에 더한다 */
export function linkWithNext(items: SessionItem[], i: number): SessionItem[] {
  if (i < 0 || i + 1 >= items.length) return items
  const id = items[i].superset ?? items[i + 1].superset ?? newId()
  const [a] = groupOf(items, i)
  const [, b] = groupOf(items, i + 1)
  return normalizeSupersets(items.map((it, k) => (k >= a && k <= b ? { ...it, superset: id } : it)))
}

/** i번 종목이 든 묶음을 푼다 */
export function unlinkGroup(items: SessionItem[], i: number): SessionItem[] {
  const [a, b] = groupOf(items, i)
  return items.map((it, k) => {
    if (k < a || k > b) return it
    const { superset: _s, ...rest } = it
    return rest
  })
}

/** 루틴에 저장할 묶음: 종목 id 목록들 */
export function supersetGroupsOf(items: SessionItem[]): string[][] {
  const out: string[][] = []
  for (let i = 0; i < items.length; ) {
    const [a, b] = groupOf(items, i)
    if (b > a) out.push(items.slice(a, b + 1).map(it => it.exerciseId))
    i = b + 1
  }
  return out
}

/** 저장해 둔 묶음을 목록에 다시 건다. 붙어 있지 않게 된 종목은 묶이지 않는다 */
export function applySupersetGroups(items: SessionItem[], groups: string[][] | undefined): SessionItem[] {
  if (!groups?.length) return items
  let out = items
  for (const g of groups) {
    const id = newId()
    out = out.map(it => (g.includes(it.exerciseId) && !it.superset ? { ...it, superset: id } : it))
  }
  return normalizeSupersets(out)
}

/** 묶음마다 A, B, C… 묶음 안 순서는 1, 2, 3… (A1, A2). 묶음이 아니면 null */
export function supersetLabels(items: SessionItem[]): (string | null)[] {
  const out: (string | null)[] = items.map(() => null)
  let g = 0
  for (let i = 0; i < items.length; ) {
    const [a, b] = groupOf(items, i)
    if (b > a) {
      const letter = String.fromCharCode(65 + (g % 26))
      for (let k = a; k <= b; k++) out[k] = `${letter}${k - a + 1}`
      g++
    }
    i = b + 1
  }
  return out
}

/**
 * 묶음 안 i번 종목의 s번 세트를 끝낸 뒤 할 일.
 * rest: 쉴 때인가 (한 바퀴가 끝났다), open: 다음에 펼칠 종목 (묶음 안에 남은 게 없으면 null)
 */
export function supersetStep(items: SessionItem[], i: number, s: number): { rest: boolean; open: number | null } {
  const [a, b] = groupOf(items, i)
  const undone = (k: number, set: number) => items[k].sets[set] !== undefined && !items[k].sets[set].done
  // 같은 바퀴에서 아직 안 한 다음 종목 (세트 수가 적은 종목은 건너뛴다)
  for (let k = i + 1; k <= b; k++) if (undone(k, s)) return { rest: false, open: k }
  // 한 바퀴 끝: 쉬고, 다음 바퀴는 묶음의 처음부터
  for (let k = a; k <= b; k++) if (undone(k, s + 1)) return { rest: true, open: k }
  for (let k = a; k <= b; k++) if (items[k].sets.some(x => !x.done)) return { rest: true, open: k }
  return { rest: true, open: null }
}
