import { Check, Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

interface FieldProps {
  label: string
  unit: string
  value: number
  inputMode: 'decimal' | 'numeric'
  dim: boolean
  onStep: (dir: 1 | -1) => void
  onCommit: (raw: string) => void
}

function NumberField({ label, unit, value, inputMode, dim, onStep, onCommit }: FieldProps) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <div className={cn('grid h-12 grid-cols-[36px_1fr_36px] items-center rounded-xl bg-muted', dim && 'opacity-60')}>
      <button type="button" aria-label={`${label} 줄이기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(-1)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <label className="flex min-w-0 items-baseline justify-center gap-0.5">
        <input
          aria-label={label}
          inputMode={inputMode}
          value={text}
          onChange={e => setText(e.target.value)}
          onFocus={e => e.target.select()}
          onBlur={() => {
            onCommit(text)
            setText(String(value))
          }}
          className="num w-full min-w-0 bg-transparent text-center text-base font-bold outline-none"
        />
        <span className="shrink-0 pr-0.5 text-[11px] text-muted-foreground">{unit}</span>
      </label>
      <button type="button" aria-label={`${label} 늘리기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(1)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}

interface Props {
  index: number
  weight: number | null
  reps: number
  done: boolean
  onWeightStep: (dir: 1 | -1) => void
  onWeightCommit: (raw: string) => void
  onRepsStep: (dir: 1 | -1) => void
  onRepsCommit: (raw: string) => void
  onToggle: () => void
}

export function SetRow(p: Props) {
  const n = p.index + 1
  return (
    <div className={cn('grid items-center gap-2', p.weight === null ? 'grid-cols-[20px_1fr_48px]' : 'grid-cols-[20px_1fr_1fr_48px]')}>
      <span className="num text-center text-sm text-muted-foreground">{n}</span>
      {p.weight !== null && (
        <NumberField label={`${n}세트 무게`} unit="kg" value={p.weight} inputMode="decimal" dim={p.done} onStep={p.onWeightStep} onCommit={p.onWeightCommit} />
      )}
      <NumberField label={`${n}세트 횟수`} unit="회" value={p.reps} inputMode="numeric" dim={p.done} onStep={p.onRepsStep} onCommit={p.onRepsCommit} />
      <button
        type="button"
        aria-label={`${n}세트 완료`}
        aria-pressed={p.done}
        onClick={p.onToggle}
        className={cn('grid size-12 place-items-center rounded-xl border-2', p.done ? 'border-ok bg-ok text-white' : 'text-transparent')}
      >
        <Check className="size-5" aria-hidden />
      </button>
    </div>
  )
}
