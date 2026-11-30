import { useLiveQuery } from 'dexie-react-hooks'
import { Star } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { getDietPrefs, getFoods, listMyFoods, recentFoods, toggleFavorite } from '@/db/diet'
import { defaultAmount, displayName, myFoodAsFood, nutritionFor, searchFoods, type Food } from '@/domain/food'
import type { MealItem } from '@/domain/types'
import { cn } from '@/lib/utils'
import { fmtKcal } from './format'
import { MyFoodDialog } from './MyFoodDialog'

/** 기록에만 남은 음식(데이터에서 못 찾는 것)을 음식 모양으로 되살린다 */
const fromItem = (it: MealItem): Food => ({ ...it.per100, id: it.foodId, name: it.name, maker: '', unit: it.unit, serving: null, pack: null, kind: 'raw' })

interface Props {
  open: boolean
  onClose: () => void
  onPick: (food: Food) => void
}

export function FoodSheet({ open, onClose, onPick }: Props) {
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [making, setMaking] = useState(false)
  const query = useDeferredValue(q)
  const mine = useLiveQuery(listMyFoods, [])
  const prefs = useLiveQuery(getDietPrefs, [])
  const recent = useLiveQuery(() => recentFoods(15), [])

  const load = useCallback(() => {
    setError('')
    getFoods().then(setFoods, (e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    if (open) load()
  }, [open, load])

  const myAsFood = useMemo(() => (mine ?? []).map(myFoodAsFood), [mine])
  const byId = useMemo(() => new Map([...(foods ?? []), ...myAsFood].map(f => [f.id, f])), [foods, myAsFood])
  const results = useMemo(() => (foods && query.trim() ? searchFoods(foods, myAsFood, query) : []), [foods, myAsFood, query])

  const row = (f: Food) => {
    const amount = defaultAmount(f, prefs?.lastAmount[f.id])
    const fav = prefs?.favorites.includes(f.id) ?? false
    return (
      <li key={f.id} className="flex items-stretch border-b">
        <button type="button" onClick={() => onPick(f)} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left">
          <span className="min-w-0">
            <span className="block">{displayName(f)}</span>{' '}
            {(f.maker || f.kind === 'mine') && <span className="block truncate text-xs text-muted-foreground">{f.kind === 'mine' ? '내 음식' : f.maker}</span>}
          </span>{' '}
          <span className="num shrink-0 text-sm text-muted-foreground">
            {fmtKcal(nutritionFor(f, amount).kcal)}kcal / {amount}{f.unit}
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

  return (
    <Drawer open={open} onOpenChange={o => !o && onClose()}>
      <DrawerContent className="h-[88dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle>음식 추가</DrawerTitle>
          <DrawerDescription>이름이나 업체로 찾습니다. 띄어 쓴 낱말이 모두 들어간 음식이 나옵니다.</DrawerDescription>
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
              <ul>{results.map(row)}</ul>
              {results.length === 0 && <p className="pt-4 text-sm text-muted-foreground">찾는 음식이 없습니다. 직접 만들 수 있습니다.</p>}
            </>
          ) : (
            <>
              {favorites.length > 0 && (
                <section aria-label="즐겨찾기" className="pt-2">
                  <h3 className="text-xs font-semibold text-muted-foreground">즐겨찾기</h3>
                  <ul>{favorites.map(row)}</ul>
                </section>
              )}
              {recents.length > 0 && (
                <section aria-label="최근에 먹은 음식" className="pt-3">
                  <h3 className="text-xs font-semibold text-muted-foreground">최근에 먹은 음식</h3>
                  <ul>{recents.map(row)}</ul>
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
