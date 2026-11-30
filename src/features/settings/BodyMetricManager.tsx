import { useLiveQuery } from 'dexie-react-hooks'
import { EyeOff } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addBodyMetric, listBodyMetrics, updateBodyMetric } from '@/db/repo'
import { cn } from '@/lib/utils'

export function BodyMetricManager() {
  const metrics = useLiveQuery(listBodyMetrics, [])
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const [error, setError] = useState('')

  const add = async () => {
    if (!name.trim()) {
      setError('항목 이름을 입력하세요.')
      return
    }
    await addBodyMetric({ name, unit })
    setName('')
    setUnit('')
    setError('')
  }

  return (
    <div className="flex flex-col gap-3">
      <ul>
        {metrics?.map(m => (
          <li key={m.id} className="flex min-h-12 items-center justify-between gap-2 border-b text-sm">
            <span className={cn(m.hidden && 'text-muted-foreground line-through')}>
              {m.name} <small className="text-xs text-muted-foreground">{m.unit}</small>
            </span>
            <button
              type="button"
              aria-label={`${m.name} 숨김`}
              aria-pressed={m.hidden}
              className={cn('grid size-11 place-items-center rounded-lg', m.hidden && 'bg-muted text-destructive')}
              onClick={() => void updateBodyMetric(m.id, { hidden: !m.hidden })}
            >
              <EyeOff className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 rounded-xl bg-muted p-3">
        <div className="flex gap-2">
          <Input aria-label="새 신체 항목 이름" placeholder="예: 허리둘레" value={name} onChange={e => setName(e.target.value)} className="h-11 bg-background" />
          <Input aria-label="새 신체 항목 단위" placeholder="단위" value={unit} onChange={e => setUnit(e.target.value)} className="h-11 w-20 shrink-0 bg-background" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-11" onClick={() => void add()}>신체 항목 추가</Button>
      </div>
      <p className="text-xs text-muted-foreground">숨긴 항목의 지난 기록은 지워지지 않고, 다시 켜면 보입니다.</p>
    </div>
  )
}
