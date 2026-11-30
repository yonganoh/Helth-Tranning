import { EyeOff, Minus, Pin, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useStretches } from '@/db/hooks'
import { addStretch, updateStretch } from '@/db/repo'
import { STRENGTH_PARTS } from '@/domain/parts'
import { MIN_REST_SEC } from '@/domain/rest'
import type { PartId, Settings, StretchWhen } from '@/domain/types'
import { cn } from '@/lib/utils'
import { Segmented } from './Segmented'

const WHEN: { value: StretchWhen; label: string }[] = [
  { value: 'pre', label: '전' },
  { value: 'post', label: '후' },
  { value: 'both', label: '둘 다' },
]
const icon = 'grid size-11 shrink-0 place-items-center rounded-lg bg-muted'

export function StretchManager({ settings }: { settings: Settings }) {
  const all = useStretches()
  const [part, setPart] = useState<PartId | 'pinned'>('pinned')
  const [name, setName] = useState('')
  const [when, setWhen] = useState<StretchWhen>('post')
  const [error, setError] = useState('')
  const rows = all.filter(s => (part === 'pinned' ? s.pinned : s.part === part))

  const add = async () => {
    if (!name.trim()) {
      setError('스트레칭 이름을 입력하세요.')
      return
    }
    if (part === 'pinned') return
    await addStretch({ name, part, when })
    setName('')
    setError('')
  }

  return (
    <div className="flex flex-col gap-3">
      <select aria-label="스트레칭 부위" value={part} onChange={e => setPart(e.target.value as PartId | 'pinned')} className="h-11 rounded-md border bg-transparent px-2 text-sm">
        <option value="pinned">항상 보여 주는 동작 (무릎 관리)</option>
        {STRENGTH_PARTS.map(p => <option key={p} value={p}>{settings.partNames[p]} 스트레칭</option>)}
      </select>
      <p className="text-xs text-muted-foreground">
        전은 운동 전, 후는 운동 후, 둘 다는 양쪽에 나옵니다. 핀을 켠 동작은 그날 부위와 상관없이 항상 맨 위에 나옵니다. 유산소만 한 날은 하체 동작이 나옵니다.
      </p>
      <ul className="max-h-96 overflow-y-auto">
        {rows.map(s => (
          <li key={s.id} className="flex flex-col gap-1 border-b py-2">
            <span className={cn('text-sm', s.hidden && 'text-muted-foreground line-through')}>{s.name}</span>
            <div className="flex items-center gap-2">
              <Segmented label={`${s.name} 언제`} value={s.when} options={WHEN} onChange={next => void updateStretch(s.id, { when: next })} />
              <button type="button" aria-label={`${s.name} 시간 줄이기`} className={icon} onClick={() => void updateStretch(s.id, { sec: Math.max(MIN_REST_SEC, s.sec - 10) })}>
                <Minus className="size-4" aria-hidden />
              </button>
              <b className="num w-10 text-center text-sm">{s.sec}초</b>
              <button type="button" aria-label={`${s.name} 시간 늘리기`} className={icon} onClick={() => void updateStretch(s.id, { sec: s.sec + 10 })}>
                <Plus className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`${s.name} 항상 보여 주기`}
                aria-pressed={s.pinned}
                className={cn(icon, 'ml-auto', s.pinned && 'bg-primary text-primary-foreground')}
                onClick={() => void updateStretch(s.id, { pinned: !s.pinned })}
              >
                <Pin className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`${s.name} 숨김`}
                aria-pressed={s.hidden}
                className={cn(icon, s.hidden && 'text-destructive')}
                onClick={() => void updateStretch(s.id, { hidden: !s.hidden })}
              >
                <EyeOff className="size-4" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {part !== 'pinned' && (
        <div className="flex flex-col gap-2 rounded-xl bg-muted p-3">
          <Input aria-label="새 스트레칭 이름" placeholder="새 스트레칭 이름" value={name} onChange={e => setName(e.target.value)} className="h-11 bg-background" />
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>{settings.partNames[part]} 부위에 추가</span>
            <Segmented label="새 스트레칭 언제" value={when} options={WHEN} onChange={setWhen} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="h-11" onClick={() => void add()}>스트레칭 추가</Button>
        </div>
      )}
    </div>
  )
}
