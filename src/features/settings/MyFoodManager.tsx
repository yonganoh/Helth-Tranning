import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { deleteMyFood, listMyFoods } from '@/db/diet'

/** 직접 만든 음식 목록. 지워도 이미 기록한 끼니의 값은 그대로 남는다 */
export function MyFoodManager() {
  const foods = useLiveQuery(listMyFoods, [])
  if (!foods) return null
  if (foods.length === 0) return <p className="text-sm text-muted-foreground">아직 만든 음식이 없습니다. 식단 탭의 음식 추가에서 만들 수 있습니다.</p>
  return (
    <ul>
      {foods.map(f => (
        <li key={f.id} className="flex min-h-12 items-center justify-between gap-2 border-b text-sm">
          <span>
            {f.name}{' '}
            <small className="num text-xs text-muted-foreground">
              100{f.unit}당 {Math.round(f.kcal)}kcal{f.serving ? ` · 1인분 ${f.serving}${f.unit}` : ''}
            </small>
          </span>
          <button type="button" aria-label={`${f.name} 지우기`} className="grid size-11 place-items-center rounded-lg" onClick={() => void deleteMyFood(f.id)}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}
