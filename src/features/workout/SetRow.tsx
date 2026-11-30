import { Check, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { clampReps, clampWeight } from '@/domain/session'
import { cn } from '@/lib/utils'

interface FieldProps {
  label: string
  value: number
  inputMode: 'decimal' | 'numeric'
  dim: boolean
  onStep: (dir: 1 | -1) => void
  normalize: (raw: string) => number
  onCommit: (value: number) => void
}

function NumberField({ label, value, inputMode, dim, onStep, normalize, onCommit }: FieldProps) {
  const [text, setText] = useState(String(value))
  // 저장된 값이 바뀌었을 때만 칸을 맞춘다. 효과(effect)로 맞추면 막 입력한 글자를 덮어쓸 수 있다
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setText(String(value))
  }
  return (
    <div className={cn('grid h-12 grid-cols-[32px_1fr_32px] items-center rounded-xl bg-muted', dim && 'opacity-60')}>
      <button type="button" aria-label={`${label} 줄이기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(-1)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        aria-label={label}
        inputMode={inputMode}
        value={text}
        onChange={e => setText(e.target.value)}
        onFocus={e => e.target.select()}
        onBlur={() => {
          const next = normalize(text)
          setText(String(next))
          if (next !== value) onCommit(next)
        }}
        className="num w-full min-w-0 bg-transparent p-0 text-center text-base font-bold outline-none"
      />
      <button type="button" aria-label={`${label} 늘리기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(1)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}

// 무게 칸은 "102.5"까지, 횟수 칸은 세 자리까지 잘리지 않게 폭을 나눈다
const COLS_WEIGHT = 'grid-cols-[16px_1.15fr_1fr_48px]'
const COLS_REPS = 'grid-cols-[16px_1fr_48px]'

/** 세트 줄 위에 한 번만 보이는 칸 이름. 단위는 여기에만 적어 숫자 칸을 넓게 쓴다 */
export function SetHeader({ withWeight }: { withWeight: boolean }) {
  return (
    <div className={cn('grid gap-2 text-center text-[11px] text-muted-foreground', withWeight ? COLS_WEIGHT : COLS_REPS)}>
      <span />
      {withWeight && <span>무게 (kg)</span>}
      <span>횟수</span>
      <span>완료</span>
    </div>
  )
}

interface Props {
  index: number
  weight: number | null
  reps: number
  done: boolean
  onWeightStep: (dir: 1 | -1) => void
  onWeightCommit: (value: number) => void
  onRepsStep: (dir: 1 | -1) => void
  onRepsCommit: (value: number) => void
  onToggle: () => void
}

export function SetRow(p: Props) {
  const n = p.index + 1
  return (
    <div className={cn('grid items-center gap-2', p.weight === null ? COLS_REPS : COLS_WEIGHT)}>
      <span className="num text-center text-sm text-muted-foreground">{n}</span>
      {p.weight !== null && (
        <NumberField label={`${n}세트 무게`} value={p.weight} inputMode="decimal" dim={p.done} onStep={p.onWeightStep} normalize={clampWeight} onCommit={p.onWeightCommit} />
      )}
      <NumberField label={`${n}세트 횟수`} value={p.reps} inputMode="numeric" dim={p.done} onStep={p.onRepsStep} normalize={clampReps} onCommit={p.onRepsCommit} />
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
