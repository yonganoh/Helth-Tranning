import type { MealItem, MyFood, Nutrients } from './types'

/** dish: 음식(밥·국·외식), raw: 원재료, processed: 가공식품, mine: 직접 만든 음식 */
export type FoodKind = 'dish' | 'raw' | 'processed' | 'mine'

export interface Food extends Nutrients {
  id: string
  name: string
  maker: string
  unit: 'g' | 'ml'
  /** 1회 제공량 */
  serving: number | null
  /** 1개(전체) 중량. 음식(dish)은 1인분 */
  pack: number | null
  kind: FoodKind
}

/** public/foods.json의 모양 (scripts/build-foods.mjs가 만든다) */
export interface FoodFile {
  source: string
  version: string
  foods: [string, string, string, number, number, number, number, number | null, number | null, number, number | null, number | null][]
}

const MIN_PORTION = 5
const KIND_BY_CODE: Record<string, FoodKind> = { D: 'dish', R: 'raw', P: 'processed' }

export function decodeFoods(file: FoodFile): Food[] {
  // 원본에 "1개(497g)"처럼 적혀 1g이 된 값이 있다. 5보다 작은 제공량·중량은 믿지 않는다
  const sane = (n: number | null) => (n !== null && n >= MIN_PORTION ? n : null)
  return file.foods.map(([id, name, maker, kcal, carb, prot, fat, sugar, sodium, liquid, serving, pack]) => ({
    id, name, maker, kcal, carb, prot, fat, sugar, sodium, unit: liquid ? 'ml' : 'g', serving: sane(serving), pack: sane(pack),
    kind: KIND_BY_CODE[id[0]] ?? 'processed',
  }))
}

export function myFoodAsFood(f: MyFood): Food {
  return { ...f, maker: '', pack: null, kind: 'mine' }
}

export const displayName = (f: Pick<Food, 'name'>) => f.name.replace(/_/g, ' ')

/** 같은 음식을 다르게 쓰는 말. 왼쪽을 오른쪽으로 맞춰서 비교한다 */
const SAME_WORDS: [RegExp, string][] = [
  [/계란/g, '달걀'],
  [/프라이/g, '후라이'],
  [/쇠고기/g, '소고기'],
  [/닭가슴살/g, '닭고기가슴'],
  [/가슴살/g, '가슴'],
]

/** 비교용 글자: 소문자, 띄어쓰기·밑줄 없음, 같은 말 맞춤 */
const norm = (text: string) => {
  let t = text.toLowerCase().replace(/[\s_]+/g, '')
  for (const [from, to] of SAME_WORDS) t = t.replace(from, to)
  return t
}

interface Key {
  /** 이름 전체 */
  name: string
  /** 이름으로 볼 수 있는 것들: 전체, 괄호 앞, 괄호 안, 밑줄 앞 첫 낱말 ("바나나_생것" → "바나나") */
  variants: string[]
  /** 같은 말 맞춤 없이 띄어쓰기만 뺀 이름들 (초성 검색용: "닭가슴살"이 "닭고기가슴"으로 바뀌면 ㄷㄱㅅ이 안 맞는다) */
  plain: string[]
  maker: string
}

// ── 초성 검색 ─────────────────────────────────────────────────────
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const HAS_JAMO = /[ㄱ-ㅎ]/
const initialOf = (ch: string) => {
  const c = ch.charCodeAt(0) - 0xac00
  return c >= 0 && c < 11172 ? CHOSEONG[Math.floor(c / 588)] : ch
}
/** word 안의 자음(ㄱ~ㅎ)은 그 자리 글자의 초성과, 나머지는 글자 그대로 비교해 처음 맞는 자리. 없으면 -1 */
function looseIndex(text: string, word: string): number {
  outer: for (let i = 0; i + word.length <= text.length; i++) {
    for (let j = 0; j < word.length; j++) {
      const q = word[j]
      const t = text[i + j]
      if (q !== t && !(q >= 'ㄱ' && q <= 'ㅎ' && initialOf(t) === q)) continue outer
    }
    return i
  }
  return -1
}

const keys = new WeakMap<Food, Key>()
const keyOf = (f: Food): Key => {
  let k = keys.get(f)
  if (k === undefined) {
    // 괄호 안은 요리·원재료에서만 다른 이름이다 (달걀부침(달걀후라이)). 가공식품은 보통 맛 이름이라 뺀다
    const inParens = f.kind === 'processed' ? [] : [...f.name.matchAll(/\(([^)]*)\)/g)].map(m => m[1])
    const outside = f.name.replace(/\([^)]*\)/g, '')
    const raw = [f.name, outside, ...inParens, outside.split('_')[0]]
    const variants = raw.map(norm).filter(Boolean)
    k = {
      name: norm(f.name),
      variants: [...new Set(variants)],
      plain: [...new Set(raw.map(t => t.toLowerCase().replace(/[\s_]+/g, '')).filter(Boolean))],
      // 업체명의 (주)·주식회사는 빼고 찾는다. 남겨 두면 '주' 한 글자에 수만 개가 걸린다
      maker: norm(f.maker.replace(/\(주\)|㈜|주식회사/g, '')),
    }
    keys.set(f, k)
  }
  return k
}

/**
 * 띄어 쓴 낱말이 모두 들어간 음식을 찾는다. 자음만 적으면 초성으로 찾는다 ("ㄷㄱㅅ" → 닭가슴살, "닭ㄱㅅ"처럼 섞어도 된다). 내 음식이 맨 위다. 그다음은 맞는 정도 순서:
 * 이름이 딱 같음 → 이름이 검색어로 시작 → 이름에 검색어가 붙어서 들어감 → 낱말이 따로 들어감 → 업체 이름까지 봐야 걸림.
 * 같은 정도면 원재료 → 요리 → 가공식품, 그다음 짧은 이름.
 */
export function searchFoods(foods: Food[], mine: Food[], query: string, limit = 60): Food[] {
  const words = query.trim().split(/\s+/).map(norm).filter(Boolean)
  if (words.length === 0) return []
  const joined = words.join('')
  const jamo = words.some(w => HAS_JAMO.test(w))
  const tier = (f: Food): number => {
    const k = keyOf(f)
    if (jamo) {
      // 초성이 섞인 검색: 같은 말 맞춤 전 이름까지 보고, 글자 대신 초성으로도 맞춘다
      const names = [k.name, ...k.plain]
      const vars = [...k.variants, ...k.plain]
      const inName = (w: string) => names.some(n => looseIndex(n, w) >= 0)
      if (!words.every(w => inName(w) || looseIndex(k.maker, w) >= 0)) return -1
      if (vars.some(v => v.length === joined.length && looseIndex(v, joined) === 0)) return 0
      if (vars.some(v => looseIndex(v, joined) === 0)) return 1
      if (inName(joined)) return 2
      if (words.every(inName)) return 3
      return 4
    }
    // 대부분은 여기서 바로 빠진다
    if (!words.every(w => k.name.includes(w) || k.maker.includes(w))) return -1
    if (k.variants.includes(joined)) return 0
    if (k.variants.some(v => v.startsWith(joined))) return 1
    if (k.name.includes(joined)) return 2
    if (words.every(w => k.name.includes(w))) return 3
    return 4
  }
  const generic = (f: Food) => (f.kind === 'raw' ? 0 : f.kind === 'dish' ? 1 : 2)
  // 걸린 것이 많아도 빠르게: 먼저 숫자로만 줄 세워 필요한 만큼 자르고, 그 안에서만 글자 순으로 정리한다
  const sorted = (list: Food[]) => {
    const hits: [Food, number][] = []
    for (const f of list) {
      const t = tier(f)
      if (t >= 0) hits.push([f, t])
    }
    const byNumbers = (a: [Food, number], b: [Food, number]) =>
      a[1] - b[1] || generic(a[0]) - generic(b[0]) || a[0].name.length - b[0].name.length
    hits.sort(byNumbers)
    return hits.slice(0, limit).sort((a, b) => byNumbers(a, b) || collator.compare(a[0].name, b[0].name)).map(h => h[0])
  }
  return [...sorted(mine), ...sorted(foods)].slice(0, limit)
}

const collator = new Intl.Collator('ko')

const r2 = (n: number) => Math.round(n * 100) / 100

/** 100g(ml)당 값으로 먹은 양의 영양 값을 구한다 */
export function nutritionFor(per100: Nutrients, amount: number): Nutrients {
  const f = amount / 100
  return {
    kcal: r2(per100.kcal * f), carb: r2(per100.carb * f), prot: r2(per100.prot * f), fat: r2(per100.fat * f),
    sugar: per100.sugar === null ? null : r2(per100.sugar * f),
    sodium: per100.sodium === null ? null : r2(per100.sodium * f),
  }
}

export interface Totals {
  kcal: number
  carb: number
  prot: number
  fat: number
  sugar: number
  sodium: number
}

export const ZERO: Totals = { kcal: 0, carb: 0, prot: 0, fat: 0, sugar: 0, sodium: 0 }

export function mealTotals(items: Pick<MealItem, 'amount' | 'per100'>[]): Totals {
  const t = { ...ZERO }
  for (const it of items) {
    const n = nutritionFor(it.per100, it.amount)
    t.kcal += n.kcal
    t.carb += n.carb
    t.prot += n.prot
    t.fat += n.fat
    t.sugar += n.sugar ?? 0
    t.sodium += n.sodium ?? 0
  }
  return { kcal: r2(t.kcal), carb: r2(t.carb), prot: r2(t.prot), fat: r2(t.fat), sugar: r2(t.sugar), sodium: r2(t.sodium) }
}

export interface Portion {
  label: string
  /** 이 단위 하나가 몇 g(ml)인가 */
  grams: number
}

/** 양을 적을 수 있는 단위: g(ml), 1회 제공량, 1개 전체(음식은 1인분) */
export function portionsOf(f: Food): Portion[] {
  const u = f.unit
  const out: Portion[] = [{ label: u, grams: 1 }]
  if (f.serving) out.push({ label: `${f.kind === 'mine' ? '1인분' : '1회 제공량'} (${f.serving}${u})`, grams: f.serving })
  if (f.pack && f.pack !== f.serving) out.push({ label: `${f.kind === 'dish' ? '1인분' : '1개 전체'} (${f.pack}${u})`, grams: f.pack })
  return out
}

/** 처음 먹는 음식은 1회 제공량(음식은 1인분), 없으면 100. 먹은 적이 있으면 지난번 양 */
export function defaultAmount(f: Food, last: number | undefined): number {
  if (last) return last
  return f.serving ?? (f.kind === 'dish' ? f.pack : null) ?? 100
}

/** 먹은 음식만 (합계·통계용) */
export const eatenItems = (items: MealItem[]): MealItem[] => items.filter(it => !it.planned)
/** 아직 먹지 않은 계획 음식만 */
export const plannedItems = (items: MealItem[]): MealItem[] => items.filter(it => it.planned)

// ── 목표에 맞게 고르기 ────────────────────────────────────────────

/** 단백질에서 오는 칼로리 비율 (0~1). 칼로리가 0이면 0 */
export const proteinShare = (n: Pick<Nutrients, 'kcal' | 'prot'>) => (n.kcal > 0 ? Math.min(1, (n.prot * 4) / n.kcal) : 0)

/**
 * 먹을 양 기준 표시. 고단백: 칼로리의 30% 이상이 단백질이고 단백질 10g 이상.
 * 당 많음: 당류 15g 이상. 나트륨 많음: 800mg 이상(하루 권장 2,000mg의 40%)
 */
export function foodTags(per100: Nutrients, amount: number): string[] {
  const n = nutritionFor(per100, amount)
  const out: string[] = []
  if (proteinShare(per100) >= 0.3 && n.prot >= 10) out.push('고단백')
  if (n.sugar !== null && n.sugar >= 15) out.push('당 많음')
  if (n.sodium !== null && n.sodium >= 800) out.push('나트륨 많음')
  return out
}

export type FoodSort = 'match' | 'protein' | 'light'
export const FOOD_SORTS: { value: FoodSort; label: string }[] = [
  { value: 'match', label: '맞는 순' },
  { value: 'protein', label: '고단백 순' },
  { value: 'light', label: '저칼로리 순' },
]

/** 검색 결과 다시 줄 세우기. 단백질 비율은 같은 칼로리에 단백질이 많은 순, 칼로리는 100g(ml)당 적은 순 */
export function sortFoods(list: Food[], by: FoodSort): Food[] {
  if (by === 'match') return list
  const key = by === 'protein' ? (f: Food) => -proteinShare(f) : (f: Food) => f.kcal
  return list.map((f, i) => [f, key(f), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])
}
