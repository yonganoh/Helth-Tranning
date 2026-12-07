import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { deleteMyFood, listMyFoods, renameMyFood } from '@/db/diet'
import type { MyFood } from '@/domain/types'

function FoodRow({ food }: { food: MyFood }) {
  const [name, setName] = useState(food.name)
  const [synced, setSynced] = useState(food.name)
  if (food.name !== synced) {
    setSynced(food.name)
    setName(food.name)
  }
  return (
    <li className="flex flex-col gap-1 border-b py-2">
      <div className="flex items-center gap-2">
        <Input
          aria-label={`${food.name} 이름`}
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== food.name) void renameMyFood(food.id, name)
            else setName(food.name)
          }}
          className="h-11"
        />
        <button type="button" aria-label={`${food.name} 지우기`} className="grid size-11 shrink-0 place-items-center rounded-lg" onClick={() => void deleteMyFood(food.id)}>
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      <small className="num text-xs text-muted-foreground">
        100{food.unit}당 {Math.round(food.kcal)}kcal{food.serving ? ` · 1인분 ${food.serving}${food.unit}` : ''}
      </small>
    </li>
  )
}

/** 직접 만든 음식 목록. 이름을 눌러 오타를 고칠 수 있다. 지워도 이미 기록한 끼니의 값은 그대로 남는다 */
export function MyFoodManager() {
  const foods = useLiveQuery(listMyFoods, [])
  if (!foods) return null
  if (foods.length === 0) return <p className="text-sm text-muted-foreground">아직 만든 음식이 없습니다. 식단 탭의 음식 추가에서 만들 수 있습니다.</p>
  return (
    <div className="flex flex-col gap-1">
      <ul>
        {foods.map(f => <FoodRow key={f.id} food={f} />)}
      </ul>
      <p className="text-xs text-muted-foreground">이름 칸을 눌러 고치면 이미 기록한 끼니의 이름도 함께 바뀝니다.</p>
    </div>
  )
}
