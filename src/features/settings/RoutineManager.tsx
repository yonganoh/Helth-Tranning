import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { useExercisesMap } from '@/db/hooks'
import { allRoutines, deleteRoutine, renameRoutine } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import type { Routine, Settings } from '@/domain/types'

function RoutineRow({ routine, names }: { routine: Routine; names: string }) {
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
      <p className="text-xs text-muted-foreground">{names}</p>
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
      {PART_IDS.filter(p => routines.some(r => r.part === p)).map(p => (
        <div key={p}>
          <h3 className="text-sm font-semibold">{settings.partNames[p]}</h3>
          <ul>
            {routines.filter(r => r.part === p).map(r => (
              <RoutineRow key={r.id} routine={r} names={r.exerciseIds.map(id => exercises.get(id)?.name ?? '삭제된 종목').join(' · ')} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
