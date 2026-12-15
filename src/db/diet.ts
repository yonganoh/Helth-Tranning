import { FOOD_DATA_VERSION } from '@/data/foodVersion'
import { decodeFoods, eatenItems, mealTotals, type Food, type FoodFile } from '@/domain/food'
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
  /** 끼니 세트: 여러 음식을 한 번에 넣는 묶음 */
  mealSets: MealSet[]
}

export interface MealSet {
  id: string
  name: string
  items: MealItem[]
}

const PREFS_KEY = 'dietPrefs'

export async function getDietPrefs(): Promise<DietPrefs> {
  const v = (await db.kv.get(PREFS_KEY))?.value as Partial<DietPrefs> | undefined
  return { favorites: v?.favorites ?? [], lastAmount: v?.lastAmount ?? {}, mealSets: v?.mealSets ?? [] }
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

/** 끼니의 음식을 세트로 저장한다. 계획 표시는 떼고, 같은 이름이 있으면 바꾼다 */
export async function saveMealSet(name: string, items: MealItem[]): Promise<MealSet> {
  const set: MealSet = { id: crypto.randomUUID(), name: name.trim(), items: items.map(({ planned: _p, ...it }) => it) }
  await patchPrefs(p => ({ ...p, mealSets: [set, ...p.mealSets.filter(x => x.name !== set.name)] }))
  return set
}

export async function deleteMealSet(id: string): Promise<void> {
  await patchPrefs(p => ({ ...p, mealSets: p.mealSets.filter(x => x.id !== id) }))
}

/** 세트의 음식을 끼니에 한꺼번에 넣는다. planned면 계획으로 넣는다 */
export async function addMealItems(mealId: string, items: MealItem[], planned: boolean): Promise<void> {
  const add = items.map(({ planned: _p, ...it }) => (planned ? { ...it, planned: true as const } : it))
  await changeMeal(mealId, m => ({ ...m, items: [...m.items, ...add] }))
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
  // 계획은 먹은 양이 아니므로 지난번 양으로 남기지 않는다
  if (!item.planned) await rememberAmount(item.foodId, item.amount)
}

export async function updateMealItem(mealId: string, index: number, amount: number): Promise<void> {
  let foodId: string | null = null
  await changeMeal(mealId, m => ({
    ...m,
    items: m.items.map((it, i) => {
      if (i !== index) return it
      if (!it.planned) foodId = it.foodId
      return { ...it, amount }
    }),
  }))
  if (foodId) await rememberAmount(foodId, amount)
}

export async function removeMealItem(mealId: string, index: number): Promise<void> {
  await changeMeal(mealId, m => ({ ...m, items: m.items.filter((_, i) => i !== index) }))
}

/** 먹음 체크. 한 음식만 또는 끼니의 계획 음식 전부 */
export async function markEaten(mealId: string, index: number | 'all'): Promise<void> {
  const eaten: MealItem[] = []
  await changeMeal(mealId, m => ({
    ...m,
    items: m.items.map((it, i) => {
      if (!it.planned || (index !== 'all' && i !== index)) return it
      const { planned: _p, ...rest } = it
      eaten.push(rest)
      return rest
    }),
  }))
  for (const it of eaten) await rememberAmount(it.foodId, it.amount)
}

/**
 * 복사한 음식의 계획 여부. 먹지 않은 계획 음식은 어디로 가도 계획으로 남고,
 * 먹은 음식은 미래 날짜로 가면 계획, 오늘·지난 날로 가면 먹은 것이 된다
 */
const copyItems = (items: MealItem[], date: string, todayKey: string): MealItem[] =>
  items.map(({ planned, ...it }) => (planned || date > todayKey ? { ...it, planned: true as const } : it))

/** 끼니를 통째로 다른 날·시각에 다시 넣는다 */
export async function copyMealTo(mealId: string, date: string, at: number, todayKey: string): Promise<Meal> {
  const from = await db.meals.get(mealId)
  if (!from) throw new Error('끼니를 찾을 수 없습니다')
  const meal: Meal = { ...from, id: crypto.randomUUID(), date, at, items: copyItems(from.items, date, todayKey) }
  await db.meals.add(meal)
  return meal
}

/** 하루 식단 전체를 다른 날로 복사한다. 시각은 그대로 둔다 */
export async function copyDayTo(fromDate: string, toDate: string, todayKey: string): Promise<void> {
  const meals = (await mealsOn(fromDate)).filter(m => m.items.length > 0)
  await db.meals.bulkAdd(meals.map(m => ({ ...m, id: crypto.randomUUID(), date: toDate, items: copyItems(m.items, toDate, todayKey) })))
}

/** 최근에 먹은 음식. 같은 음식은 한 번만, 최근 것부터 */
export async function recentFoods(limit: number): Promise<MealItem[]> {
  const meals = (await db.meals.toArray()).sort(byTime).reverse()
  const out: MealItem[] = []
  const seen = new Set<string>()
  for (const m of meals) {
    for (const it of [...m.items].reverse()) {
      if (it.planned || seen.has(it.foodId)) continue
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

/** 내 음식 이름을 고친다. 이미 기록한 끼니에 들어간 그 음식 이름도 같이 고친다 (오타 고치기) */
export async function renameMyFood(id: string, name: string): Promise<void> {
  const next = name.trim()
  if (!next) return
  await db.transaction('rw', db.myFoods, db.meals, db.kv, async () => {
    await db.myFoods.update(id, { name: next })
    const prefs = await getDietPrefs()
    if (prefs.mealSets.some(s => s.items.some(it => it.foodId === id))) {
      const mealSets = prefs.mealSets.map(s => ({ ...s, items: s.items.map(it => (it.foodId === id ? { ...it, name: next } : it)) }))
      await db.kv.put({ key: PREFS_KEY, value: { ...prefs, mealSets } })
    }
    const meals = (await db.meals.toArray()).filter(m => m.items.some(it => it.foodId === id))
    for (const m of meals) await db.meals.put({ ...m, items: m.items.map(it => (it.foodId === id ? { ...it, name: next } : it)) })
  })
}

export async function deleteMyFood(id: string): Promise<void> {
  await db.myFoods.delete(id)
}

// ── 기록으로 목표 다시 맞추기 ────────────────────────────────────────

/** 날짜별로 먹은 칼로리 (계획 제외). 먹은 게 없는 날은 빠진다 */
export async function dailyIntake(fromKey: string, toKey: string): Promise<{ date: string; kcal: number }[]> {
  const byDay = new Map<string, MealItem[]>()
  for (const m of await mealsBetween(fromKey, toKey)) byDay.set(m.date, [...(byDay.get(m.date) ?? []), ...eatenItems(m.items)])
  return [...byDay].map(([date, items]) => ({ date, kcal: mealTotals(items).kcal })).filter(d => d.kcal > 0)
}
