import type { Exercise } from './types'

const norm = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
const bigrams = (s: string) => {
  const out = new Set<string>()
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2))
  return out
}
/** 두 이름이 얼마나 겹치는지 0~1 (두 글자씩 잘라 겹치는 비율) */
function overlap(a: string, b: string): number {
  const [x, y] = [bigrams(a), bigrams(b)]
  if (x.size === 0 || y.size === 0) return 0
  let same = 0
  for (const g of x) if (y.has(g)) same++
  return (2 * same) / (x.size + y.size)
}

const MACHINE = /머신|기구|레버리지|스미스|케이블/
const MIN_SCORE = 0.5

/**
 * 사진이 없는 종목과 이름이 가장 비슷한, 사진 있는 종목. 같은 부위에서만 찾는다.
 * "머신"·"기구"라는 말은 빼고 견주되, 머신 종목이면 머신 사진을 조금 더 친다. 충분히 비슷한 것이 없으면 null.
 */
export function similarExercise(target: Exercise, all: Exercise[]): Exercise | null {
  const wantsMachine = MACHINE.test(target.name)
  const name = norm(target.name.replace(/머신|기구/g, ''))
  if (name.length < 2) return null
  let best: Exercise | null = null
  let bestScore = 0
  for (const e of all) {
    if (e.id === target.id || e.part !== target.part || e.images.length === 0 || e.imageFrom) continue
    const base = overlap(name, norm((e.seedName ?? e.name).replace(/머신|기구/g, '')))
    if (base < MIN_SCORE) continue
    const score = base + (wantsMachine && MACHINE.test(e.seedName ?? e.name) ? 0.1 : 0) + (e.featured ? 0.01 : 0)
    if (score > bestScore) [best, bestScore] = [e, score]
  }
  return best
}
