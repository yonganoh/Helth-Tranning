import { useLiveQuery } from 'dexie-react-hooks'
import { Star, X } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { deleteMealSet, getDietPrefs, getFoods, listMyFoods, recentFoods, toggleFavorite, type MealSet } from '@/db/diet'
import { BASIC_PROTEIN_QUERIES, suggestForRemaining, type Remaining } from '@/domain/dietCoach'
import { defaultAmount, displayName, FOOD_SORTS, foodTags, mealTotals, myFoodAsFood, nutritionFor, searchFoods, sortFoods, type Food, type FoodSort } from '@/domain/food'
import type { MealItem } from '@/domain/types'
import { Segmented } from '@/features/settings/Segmented'
import { cn } from '@/lib/utils'
import { fmt, fmtKcal } from './format'
import { MyFoodDialog } from './MyFoodDialog'

/** 기록에만 남은 음식(데이터에서 못 찾는 것)을 음식 모양으로 되살린다 */
const fromItem = (it: MealItem): Food => ({ ...it.per100, id: it.foodId, name: it.name, maker: '', unit: it.unit, serving: null, pack: null, kind: 'raw' })

interface Props {
  open: boolean
  onClose: () => void
  /** amount: 추천에서 고르면 추천한 양 */
  onPick: (food: Food, amount?: number) => void
  onPickSet: (set: MealSet) => void
  /** 이 날 남은 목표 (목표가 없으면 null) */
  remaining: Remaining | null
}

export function FoodSheet({ open, onClose, onPick, onPickSet, remaining }: Props) {
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [making, setMaking] = useState(false)
  const [sort, setSort] = useState<FoodSort>('match')
  // 지우기를 한 번 누른 세트 (한 번 더 누르면 지운다)
  const [deleting, setDeleting] = useState<string | null>(null)
  const query = useDeferredValue(q)
  const mine = useLiveQuery(listMyFoods, [])
  const prefs = useLiveQuery(getDietPrefs, [])
  const recent = useLiveQuery(() => recentFoods(30), [])

  const load = useCallback(() => {
    setError('')
    getFoods().then(setFoods, (e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    if (open) load()
  }, [open, load])

  const myAsFood = useMemo(() => (mine ?? []).map(myFoodAsFood), [mine])
  const byId = useMemo(() => new Map([...(foods ?? []), ...myAsFood].map(f => [f.id, f])), [foods, myAsFood])
  // 정렬할 때는 더 넓게 찾은 뒤 줄 세운다
  const results = useMemo(
    () => (foods && query.trim() ? sortFoods(searchFoods(foods, myAsFood, query, sort === 'match' ? 60 : 200), sort).slice(0, 60) : []),
    [foods, myAsFood, query, sort],
  )
  const basics = useMemo(() => (foods ? BASIC_PROTEIN_QUERIES.flatMap(q => searchFoods(foods, [], q, 1)) : []), [foods])

  const row = (f: Food) => {
    const amount = defaultAmount(f, prefs?.lastAmount[f.id])
    const fav = prefs?.favorites.includes(f.id) ?? false
    const n = nutritionFor(f, amount)
    const tags = foodTags(f, amount)
    return (
      <li key={f.id} className="flex items-stretch border-b">
        <button type="button" onClick={() => onPick(f)} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left">
          <span className="min-w-0">
            <span className="block">{displayName(f)}</span>{' '}
            {(f.maker || f.kind === 'mine') && <span className="block truncate text-xs text-muted-foreground">{f.kind === 'mine' ? '내 음식' : f.maker}</span>}
            {tags.length > 0 && (
              <span className="mt-0.5 flex flex-wrap gap-1">
                {tags.map(t => (
                  <span key={t} className={cn('rounded px-1.5 text-[11px] font-medium', t === '고단백' ? 'bg-primary/15 text-primary' : 'bg-destructive/10 text-destructive')}>{t}</span>
                ))}
              </span>
            )}
          </span>{' '}
          <span className="num shrink-0 text-right text-sm text-muted-foreground">
            <span className="block">{fmtKcal(n.kcal)}kcal / {amount}{f.unit}</span>
            <span className="block text-xs">단백질 {fmt(n.prot)}g</span>
          </span>
        </button>
        <button
          type="button"
          aria-label={`${displayName(f)} 즐겨찾기`}
          aria-pressed={fav}
          onClick={() => void toggleFavorite(f.id)}
          className={cn('grid w-11 shrink-0 place-items-center', fav ? 'text-primary' : 'text-muted-foreground')}
        >
          <Star className="size-5" fill={fav ? 'currentColor' : 'none'} aria-hidden />
        </button>
      </li>
    )
  }

  const favorites = (prefs?.favorites ?? []).flatMap(id => byId.get(id) ?? [])
  const recents = (recent ?? []).map(it => byId.get(it.foodId) ?? fromItem(it))
  const sets = prefs?.mealSets ?? []
  // 평소 먹는 음식(즐겨찾기·최근·내 음식)을 먼저, 모자라면 기본 단백질 음식
  const picks = remaining
    ? suggestForRemaining(
      [
        ...[...favorites, ...recents, ...myAsFood].map(food => ({ food, usual: defaultAmount(food, prefs?.lastAmount[food.id]) })),
        ...basics.map(food => ({ food, usual: null })),
      ],
      remaining,
    )
    : []

  return (
    <Drawer open={open} onOpenChange={o => !o && onClose()}>
      <DrawerContent className="h-[88dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle>음식 추가</DrawerTitle>
          <DrawerDescription>이름이나 업체로 찾습니다. 초성(ㄷㄱㅅ)으로도 찾을 수 있습니다.</DrawerDescription>
        </DrawerHeader>
        <div className="px-4">
          <Input
            type="search"
            aria-label="음식 검색"
            placeholder="예: 닭가슴살, 김치찌개, 바나나우유"
            value={q}
            onChange={e => setQ(e.target.value)}
            className="h-12 border-2 border-primary text-base"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1">
          {error ? (
            <div className="flex flex-col gap-3 pt-4">
              <p role="alert" className="text-sm text-destructive">{error}</p>
              <Button variant="outline" className="h-11" onClick={load}>다시 받기</Button>
            </div>
          ) : !foods ? (
            <p className="pt-4 text-sm text-muted-foreground">음식 데이터를 불러오는 중입니다. 처음 한 번은 약 2MB(압축)를 받느라 시간이 걸립니다.</p>
          ) : query.trim() ? (
            <>
              <div className="pb-1 pt-2">
                <Segmented label="정렬" value={sort} options={FOOD_SORTS} onChange={setSort} />
              </div>
              <ul>{results.map(row)}</ul>
              {results.length === 0 && <p className="pt-4 text-sm text-muted-foreground">찾는 음식이 없습니다. 직접 만들 수 있습니다.</p>}
            </>
          ) : (
            <>
              {remaining && (remaining.kcal !== null || remaining.prot !== null) && (
                <section aria-label="남은 목표 채우기" className="mt-2 rounded-2xl bg-muted p-3">
                  <h3 className="num text-sm font-semibold">
                    남은 목표 {[
                      remaining.kcal !== null && (remaining.kcal > 0 ? `${fmtKcal(remaining.kcal)}kcal` : `칼로리 ${fmtKcal(-remaining.kcal)}kcal 넘음`),
                      remaining.prot !== null && (remaining.prot > 0 ? `단백질 ${fmt(remaining.prot)}g` : '단백질 다 채움'),
                    ].filter(Boolean).join(' · ')}
                  </h3>
                  {picks.length > 0 ? (
                    <ul className="mt-1">
                      {picks.map(p => (
                        <li key={p.food.id} className="border-b last:border-0">
                          <button type="button" onClick={() => onPick(p.food, p.amount)} className="flex min-h-12 w-full flex-col justify-center py-1.5 text-left text-sm">
                            <span className="block w-full truncate">{displayName(p.food)}</span>
                            <span className="num block text-xs text-muted-foreground">{p.amount}{p.food.unit} · 단백질 {p.prot}g · {fmtKcal(p.kcal)}kcal</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    remaining.prot !== null && remaining.prot >= 5 && <p className="mt-1 text-xs text-muted-foreground">남은 칼로리 안에서 단백질을 채울 음식을 찾지 못했습니다.</p>
                  )}
                </section>
              )}
              {sets.length > 0 && (
                <section aria-label="끼니 세트" className="pt-3">
                  <h3 className="text-xs font-semibold text-muted-foreground">끼니 세트 (한 번에 넣기)</h3>
                  <ul>
                    {sets.map(set => (
                      <li key={set.id} className="flex items-stretch border-b">
                        <button type="button" onClick={() => onPickSet(set)} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left">
                          <span className="min-w-0">
                            <span className="block font-medium">{set.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">{set.items.map(displayName).join(', ')}</span>
                          </span>
                          <span className="num shrink-0 text-sm text-muted-foreground">{fmtKcal(mealTotals(set.items).kcal)}kcal</span>
                        </button>
                        {deleting === set.id ? (
                          <button type="button" className="shrink-0 px-2 text-sm font-medium text-destructive" onClick={() => void deleteMealSet(set.id).then(() => setDeleting(null))}>
                            지우기
                          </button>
                        ) : (
                          <button type="button" aria-label={`${set.name} 세트 지우기`} className="grid w-11 shrink-0 place-items-center text-muted-foreground" onClick={() => setDeleting(set.id)}>
                            <X className="size-4" aria-hidden />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {favorites.length > 0 && (
                <section aria-label="즐겨찾기" className="pt-2">
                  <h3 className="text-xs font-semibold text-muted-foreground">즐겨찾기</h3>
                  <ul>{favorites.map(row)}</ul>
                </section>
              )}
              {recents.length > 0 && (
                <section aria-label="최근에 먹은 음식" className="pt-3">
                  <h3 className="text-xs font-semibold text-muted-foreground">최근에 먹은 음식</h3>
                  <ul>{recents.slice(0, 15).map(row)}</ul>
                </section>
              )}
            </>
          )}
          <Button variant="outline" className="mt-4 h-12 w-full" onClick={() => setMaking(true)}>직접 만들기</Button>
        </div>
      </DrawerContent>
      {making && (
        <MyFoodDialog
          initialName={q.trim()}
          onClose={() => setMaking(false)}
          onSaved={f => {
            setMaking(false)
            onPick(myFoodAsFood(f))
          }}
        />
      )}
    </Drawer>
  )
}
