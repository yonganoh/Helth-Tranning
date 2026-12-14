import { useLiveQuery } from 'dexie-react-hooks'
import { GripVertical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { useExercisesMap } from '@/db/hooks'
import { allRoutines, deleteRoutine, moveRoutineExercise, renameRoutine } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import { countedSets } from '@/domain/session'
import type { Routine, Settings } from '@/domain/types'
import { SortableCard, SortableCards } from '@/features/workout/SortableCards'

function RoutineRow({ routine, nameOf }: { routine: Routine; nameOf: (id: string) => string }) {
  const [name, setName] = useState(routine.name)
  const [synced, setSynced] = useState(routine.name)
  if (routine.name !== synced) {
    setSynced(routine.name)
    setName(routine.name)
  }
  return (
    <li className="flex flex-col gap-1 border-b py-2">
      <div className="flex items-center gap-2">
        <Input
          aria-label={`${routine.name} 이름`}
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== routine.name) void renameRoutine(routine.id, name)
            else setName(routine.name)
          }}
          className="h-11"
        />
        <button
          type="button"
          aria-label={`${routine.name} 지우기`}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-destructive"
          onClick={() => void deleteRoutine(routine.id)}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      {/* 길게 눌러 끌어서 종목 순서를 바꾼다 */}
      <SortableCards ids={routine.exerciseIds.map((id, i) => `${i}:${id}`)} onMove={(from, to) => void moveRoutineExercise(routine.id, from, to)}>
        <div role="list" aria-label={`${routine.name} 종목 순서`} className="flex flex-col gap-1">
          {routine.exerciseIds.map((id, i) => (
            <SortableCard key={`${i}:${id}`} id={`${i}:${id}`}>
              {handle => (
                <div
                  role="listitem"
                  {...handle}
                  className="flex min-h-11 touch-manipulation items-center gap-2 rounded-lg bg-surface-2 px-2 text-sm select-none [-webkit-touch-callout:none]"
                >
                  <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="num w-5 shrink-0 text-xs text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{nameOf(id)}</span>
                  <span className="num shrink-0 text-xs text-muted-foreground">
                    {routine.sets?.[id]?.length ? `${countedSets(routine.sets[id]).length}세트` : '지난 기록'}
                  </span>
                </div>
              )}
            </SortableCard>
          ))}
        </div>
      </SortableCards>
    </li>
  )
}

export function RoutineManager({ settings }: { settings: Settings }) {
  const routines = useLiveQuery(allRoutines, [])
  const exercises = useExercisesMap()
  if (!routines) return null
  if (routines.length === 0) {
    return <p className="text-sm text-muted-foreground">운동 화면의 「루틴으로 저장」으로 만들 수 있습니다.</p>
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">종목을 길게 눌러 끌면 순서가 바뀝니다.</p>
      {PART_IDS.filter(p => routines.some(r => r.part === p)).map(p => (
        <div key={p}>
          <h3 className="text-sm font-semibold">{settings.partNames[p]}</h3>
          <ul>
            {routines.filter(r => r.part === p).map(r => (
              <RoutineRow key={r.id} routine={r} nameOf={id => exercises.get(id)?.name ?? '삭제된 종목'} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
