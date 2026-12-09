import { useLiveQuery } from 'dexie-react-hooks'
import { EyeOff, Pencil, Star } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addExercise, manageExercises, updateExercise } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import type { Exercise, PartId, RecordMode, Settings } from '@/domain/types'
import { cn } from '@/lib/utils'

const selectClass = 'h-11 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm'

function Row({ ex, partName }: { ex: Exercise; partName: string }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(ex.name)
  const commit = () => {
    const next = name.trim()
    if (next && next !== ex.name) void updateExercise(ex.id, { name: next })
    else setName(ex.name)
    setRenaming(false)
  }
  const icon = 'grid size-11 shrink-0 place-items-center rounded-lg'
  return (
    <li className="flex items-center gap-1 border-b py-1">
      {renaming ? (
        <Input
          autoFocus
          aria-label={`${ex.name} 새 이름`}
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={e => e.key === 'Enter' && commit()}
          className="h-11 flex-1"
        />
      ) : (
        <span className={cn('min-w-0 flex-1 text-sm', ex.hidden && 'text-muted-foreground line-through')}>
          {ex.name} <small className="text-xs text-muted-foreground">{partName}</small>
        </span>
      )}
      <button type="button" aria-label={`${ex.name} 이름 수정`} className={icon} onClick={() => setRenaming(true)}>
        <Pencil className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`${ex.name} 즐겨찾기`}
        aria-pressed={ex.favorite}
        className={cn(icon, ex.favorite && 'text-primary')}
        onClick={() => void updateExercise(ex.id, { favorite: !ex.favorite })}
      >
        <Star className="size-4" fill={ex.favorite ? 'currentColor' : 'none'} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`${ex.name} 숨김`}
        aria-pressed={ex.hidden}
        className={cn(icon, ex.hidden && 'bg-muted text-destructive')}
        onClick={() => void updateExercise(ex.id, { hidden: !ex.hidden })}
      >
        <EyeOff className="size-4" aria-hidden />
      </button>
    </li>
  )
}

export function ExerciseManager({ settings }: { settings: Settings }) {
  const [name, setName] = useState('')
  const [part, setPart] = useState<PartId>('chest')
  const [mode, setMode] = useState<RecordMode>('weight_reps')
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const rows = useLiveQuery(() => manageExercises(q), [q])

  const add = async () => {
    if (!name.trim()) {
      setError('종목 이름을 입력하세요.')
      return
    }
    await addExercise({ name, part, mode })
    setName('')
    setError('')
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-xl bg-muted p-3">
        <Input aria-label="새 종목 이름" placeholder="새 종목 이름" value={name} onChange={e => setName(e.target.value)} className="h-11 bg-background" />
        <div className="flex gap-2">
          <select aria-label="새 종목 부위" value={part} onChange={e => setPart(e.target.value as PartId)} className={selectClass}>
            {PART_IDS.map(p => <option key={p} value={p}>{settings.partNames[p]}</option>)}
          </select>
          <select aria-label="새 종목 기록 방식" value={mode} onChange={e => setMode(e.target.value as RecordMode)} className={selectClass}>
            <option value="weight_reps">무게 × 횟수</option>
            <option value="assist_reps">보조 무게 × 횟수 (어시스트 머신)</option>
            <option value="reps">횟수만</option>
            <option value="time">시간</option>
            <option value="time_distance">시간·거리 (유산소)</option>
          </select>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-11" onClick={() => void add()}>종목 추가</Button>
      </div>

      <Input
        type="search"
        aria-label="관리할 종목 검색"
        placeholder="종목 검색 (한글·영어)"
        value={q}
        onChange={e => setQ(e.target.value)}
        className="h-11"
      />
      <p className="text-xs text-muted-foreground">연필은 이름 수정, 별은 즐겨찾기(목록 맨 위), 눈은 숨김입니다. 검색하면 나머지 종목도 나옵니다.</p>
      <ul className="max-h-80 overflow-y-auto">
        {rows?.map(ex => <Row key={ex.id} ex={ex} partName={settings.partNames[ex.part]} />)}
      </ul>
    </div>
  )
}
