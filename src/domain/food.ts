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

const KIND_BY_CODE: Record<string, FoodKind> = { D: 'dish', R: 'raw', P: 'processed' }

export function decodeFoods(file: FoodFile): Food[] {
  return file.foods.map(([id, name, maker, kcal, carb, prot, fat, sugar, sodium, liquid, serving, pack]) => ({
    id, name, maker, kcal, carb, prot, fat, sugar, sodium, unit: liquid ? 'ml' : 'g', serving, pack,
    kind: KIND_BY_CODE[id[0]] ?? 'processed',
  }))
}

export function myFoodAsFood(f: MyFood): Food {
  return { ...f, maker: '', pack: null, kind: 'mine' }
}

export const displayName = (f: Pick<Food, 'name'>) => f.name.replace(/_/g, ' ')

const keys = new WeakMap<Food, string>()
const keyOf = (f: Food) => {
  let k = keys.get(f)
  if (k === undefined) {
    k = `${f.name} ${f.maker}`.replace(/_/g, ' ').toLowerCase()
    keys.set(f, k)
  }
  return k
}

/**
 * 띄어 쓴 낱말이 모두 들어간 음식을 찾는다. 내 음식이 맨 위, 그다음 검색어로 시작하는 이름, 짧은 이름 순이다.
 */
export function searchFoods(foods: Food[], mine: Food[], query: string, limit = 60): Food[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const first = words[0]
  const hit = (f: Food) => {
    const k = keyOf(f)
    return words.every(w => k.includes(w))
  }
  const rank = (f: Food) => (keyOf(f).startsWith(first) ? 0 : 1)
  const sorted = (list: Food[]) =>
    list.filter(hit).sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length || a.name.localeCompare(b.name, 'ko'))
  return [...sorted(mine), ...sorted(foods)].slice(0, limit)
}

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
