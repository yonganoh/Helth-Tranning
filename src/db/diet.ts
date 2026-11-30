import { FOOD_DATA_VERSION } from '@/data/foodVersion'
import { decodeFoods, type Food, type FoodFile } from '@/domain/food'
import type { Meal, MealItem, MyFood } from '@/domain/types'
import { db } from './db'

// ── 식약처 음식 데이터 ──────────────────────────────────────────────
// 앱 파일에 넣으면 무거워서, 식단 탭을 처음 열 때 한 번 받아 폰에 저장한다

const FOOD_KEY = 'foodData'
let cache: { version: string; foods: Food[] } | null = null
let loading: Promise<Food[]> | null = null

/** 테스트에서: 받는 중인 음식 데이터를 기다린다 (다음 테스트가 저장소를 지우기 전에) */
export const _pendingFoods = () => (loading ?? Promise.resolve([])).catch(() => [])

/** 테스트에서 메모리 캐시를 비운다 */
export function _resetFoodCache() {
  cache = null
  loading = null
}

/**
 * 음식 데이터를 준다. 폰에 저장한 것이 이 앱 버전용이면 그것을 쓰고, 아니면 받아 온다.
 * 받은 파일의 버전이 달라도(브라우저에 남은 옛 파일 등) "이 앱 버전용으로 받았다"고 기억해, 매번 다시 받지 않는다.
 */
export function getFoods(version: string = FOOD_DATA_VERSION): Promise<Food[]> {
  if (cache?.version === version) return Promise.resolve(cache.foods)
  loading ??= (async () => {
    try {
      const stored = (await db.kv.get(FOOD_KEY))?.value as { wanted?: string; file?: FoodFile } | undefined
      let file = stored?.wanted === version ? (stored.file ?? null) : null
      if (!file) {
        let res: Response
        try {
          res = await fetch(`${import.meta.env.BASE_URL}foods.json?v=${encodeURIComponent(version)}`)
        } catch {
          throw new Error('음식 데이터를 받지 못했습니다. 인터넷 연결을 확인하고 다시 해 보세요.')
        }
        if (!res.ok) throw new Error(`음식 데이터를 받지 못했습니다 (${res.status}). 잠시 뒤 다시 해 보세요.`)
        file = (await res.json()) as FoodFile
        try {
          await db.kv.put({ key: FOOD_KEY, value: { wanted: version, file } })
        } catch {
          // 폰 저장 공간이 모자라도 이번에 받은 것은 쓴다 (다음에 열 때 다시 받는다)
        }
      }
      cache = { version, foods: decodeFoods(file) }
      return cache.foods
    } finally {
      loading = null
    }
  })()
  return loading
}

// ── 즐겨찾기와 지난번 양 ────────────────────────────────────────────

export interface DietPrefs {
  favorites: string[]
  /** 음식마다 지난번에 먹은 양 */
  lastAmount: Record<string, number>
}

const PREFS_KEY = 'dietPrefs'

export async function getDietPrefs(): Promise<DietPrefs> {
  const v = (await db.kv.get(PREFS_KEY))?.value as Partial<DietPrefs> | undefined
  return { favorites: v?.favorites ?? [], lastAmount: v?.lastAmount ?? {} }
}

async function patchPrefs(change: (p: DietPrefs) => DietPrefs) {
  await db.transaction('rw', db.kv, async () => {
    await db.kv.put({ key: PREFS_KEY, value: change(await getDietPrefs()) })
  })
}

export async function toggleFavorite(foodId: string): Promise<void> {
  await patchPrefs(p => ({
    ...p,
    favorites: p.favorites.includes(foodId) ? p.favorites.filter(x => x !== foodId) : [foodId, ...p.favorites],
  }))
}

const rememberAmount = (foodId: string, amount: number) =>
  patchPrefs(p => ({ ...p, lastAmount: { ...p.lastAmount, [foodId]: amount } }))

// ── 끼니 ────────────────────────────────────────────────────────────

const byTime = (a: Meal, b: Meal) => a.date.localeCompare(b.date) || a.at - b.at

export async function mealsOn(date: string): Promise<Meal[]> {
  return (await db.meals.where('date').equals(date).toArray()).sort(byTime)
}

export async function mealsBetween(fromKey: string, toKey: string): Promise<Meal[]> {
  return (await db.meals.where('date').between(fromKey, toKey, true, true).toArray()).sort(byTime)
}

export async function addMeal(date: string, at: number, name = ''): Promise<Meal> {
  const meal: Meal = { id: crypto.randomUUID(), date, at, name, items: [] }
  await db.meals.add(meal)
  return meal
}

async function changeMeal(id: string, change: (m: Meal) => Meal): Promise<void> {
  await db.transaction('rw', db.meals, async () => {
    const m = await db.meals.get(id)
    if (m) await db.meals.put(change(m))
  })
}

export async function updateMeal(id: string, patch: Partial<Pick<Meal, 'name' | 'at'>>): Promise<void> {
  await changeMeal(id, m => ({ ...m, ...patch }))
}

export async function deleteMeal(id: string): Promise<void> {
  await db.meals.delete(id)
}

export async function addMealItem(mealId: string, item: MealItem): Promise<void> {
  await changeMeal(mealId, m => ({ ...m, items: [...m.items, item] }))
  await rememberAmount(item.foodId, item.amount)
}

export async function updateMealItem(mealId: string, index: number, amount: number): Promise<void> {
  let foodId: string | null = null
  await changeMeal(mealId, m => ({
    ...m,
    items: m.items.map((it, i) => {
      if (i !== index) return it
      foodId = it.foodId
      return { ...it, amount }
    }),
  }))
  if (foodId) await rememberAmount(foodId, amount)
}

export async function removeMealItem(mealId: string, index: number): Promise<void> {
  await changeMeal(mealId, m => ({ ...m, items: m.items.filter((_, i) => i !== index) }))
}

/** 끼니를 통째로 다른 날·시각에 다시 넣는다 */
export async function copyMealTo(mealId: string, date: string, at: number): Promise<Meal> {
  const from = await db.meals.get(mealId)
  if (!from) throw new Error('끼니를 찾을 수 없습니다')
  const meal: Meal = { ...from, id: crypto.randomUUID(), date, at, items: from.items.map(it => ({ ...it })) }
  await db.meals.add(meal)
  return meal
}

/** 최근에 먹은 음식. 같은 음식은 한 번만, 최근 것부터 */
export async function recentFoods(limit: number): Promise<MealItem[]> {
  const meals = (await db.meals.toArray()).sort(byTime).reverse()
  const out: MealItem[] = []
  const seen = new Set<string>()
  for (const m of meals) {
    for (const it of [...m.items].reverse()) {
      if (seen.has(it.foodId)) continue
      seen.add(it.foodId)
      out.push(it)
      if (out.length >= limit) return out
    }
  }
  return out
}

// ── 내 음식 ─────────────────────────────────────────────────────────

export async function listMyFoods(): Promise<MyFood[]> {
  return (await db.myFoods.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

export async function saveMyFood(input: Omit<MyFood, 'id'> & { id?: string }): Promise<MyFood> {
  const food: MyFood = { ...input, id: input.id ?? `my-${crypto.randomUUID()}`, name: input.name.trim() }
  await db.myFoods.put(food)
  return food
}

export async function deleteMyFood(id: string): Promise<void> {
  await db.myFoods.delete(id)
}
