import { Check, Minus, Plus, Square, Timer } from 'lucide-react'
import { useState } from 'react'
import { clampKm, clampReps, clampSec, clampWeight, formatDuration, parseDuration, stepWeight } from '@/domain/session'
import { KIND_NAMES } from '@/domain/method'
import type { RecordMode, SetEntry, SetKind } from '@/domain/types'
import { cn } from '@/lib/utils'

interface FieldProps<T> {
  label: string
  value: T
  format: (value: T) => string
  normalize: (raw: string) => T
  onCommit: (value: T) => void
  onStep?: (dir: 1 | -1) => void
  inputMode: 'decimal' | 'numeric' | 'text'
  dim: boolean
  readOnly?: boolean
  placeholder?: string
}

function Field<T>({ label, value, format, normalize, onCommit, onStep, inputMode, dim, readOnly, placeholder }: FieldProps<T>) {
  const shown = format(value)
  const [text, setText] = useState(shown)
  // 저장된 값이 바뀌었을 때만 칸을 맞춘다. 효과(effect)로 맞추면 막 입력한 글자를 덮어쓸 수 있다
  const [synced, setSynced] = useState(shown)
  if (shown !== synced) {
    setSynced(shown)
    setText(shown)
  }
  const input = (
    <input
      aria-label={label}
      inputMode={inputMode}
      value={text}
      readOnly={readOnly}
      placeholder={placeholder}
      onChange={e => setText(e.target.value)}
      onFocus={e => e.target.select()}
      onBlur={() => {
        if (readOnly) return
        const next = normalize(text)
        setText(format(next))
        if (format(next) !== shown) onCommit(next)
      }}
      className="num w-full min-w-0 bg-transparent p-0 text-center text-base font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground"
    />
  )
  if (!onStep) {
    return <div className={cn('flex h-12 items-center rounded-xl bg-muted px-2', dim && 'opacity-60')}>{input}</div>
  }
  return (
    <div className={cn('grid h-12 grid-cols-[32px_1fr_32px] items-center rounded-xl bg-muted', dim && 'opacity-60')}>
      <button type="button" aria-label={`${label} 줄이기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(-1)}>
        <Minus className="size-4" aria-hidden />
      </button>
      {input}
      <button type="button" aria-label={`${label} 늘리기`} className="grid h-12 place-items-center text-muted-foreground" onClick={() => onStep(1)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}

// 무게 칸은 "102.5"까지, 횟수 칸은 세 자리까지 잘리지 않게 폭을 나눈다
const COLS = {
  weight: 'grid-cols-[16px_1.15fr_1fr_48px]',
  reps: 'grid-cols-[16px_1fr_48px]',
  time: 'grid-cols-[16px_1fr_48px_48px]',
  cardio: 'grid-cols-[16px_1fr_1fr_48px_48px]',
}

/** 세트 번호 자리에 적는 세트 종류의 한 글자 표시 */
export const KIND_MARK: Record<SetKind, string> = { warmup: '워', top: '탑', backoff: '백', drop: '드', rest_pause: 'R' }

type Layout = keyof typeof COLS

export function layoutFor(mode: RecordMode, withWeight: boolean): Layout {
  if (mode === 'time') return 'time'
  if (mode === 'time_distance') return 'cardio'
  return mode === 'weight_reps' || withWeight ? 'weight' : 'reps'
}

/** 세트 줄 위에 한 번만 보이는 칸 이름. 단위는 여기에만 적어 숫자 칸을 넓게 쓴다 */
export function SetHeader({ layout, distanceUnit }: { layout: Layout; distanceUnit: string }) {
  const names: Record<Layout, string[]> = {
    weight: ['무게 (kg)', '횟수', '완료'],
    reps: ['횟수', '완료'],
    time: ['시간 (초)', '재기', '완료'],
    cardio: ['시간 (분:초)', `거리 (${distanceUnit})`, '재기', '완료'],
  }
  return (
    <div className={cn('grid gap-2 text-center text-[11px] text-muted-foreground', COLS[layout])}>
      <span />
      {names[layout].map(n => <span key={n}>{n}</span>)}
    </div>
  )
}

interface Props {
  index: number
  layout: Layout
  set: SetEntry
  weightStep: number
  /** 이 줄에서 스톱워치가 돌고 있으면 지금까지 흐른 초 */
  running: number | null
  onPatch: (change: (set: SetEntry) => Partial<SetEntry>) => void
  onToggle: () => void
  onStopwatch: () => void
}

export function SetRow({ index, layout, set, weightStep, running, onPatch, onToggle, onStopwatch }: Props) {
  const n = index + 1
  const name = layout === 'cardio' ? `${n}번` : `${n}세트`
  const num = String
  const stopwatch = (
    <button
      type="button"
      aria-label={`${name} 스톱워치 ${running === null ? '시작' : '멈춤'}`}
      onClick={onStopwatch}
      className={cn('grid size-12 place-items-center rounded-xl border-2', running !== null && 'border-primary bg-primary text-primary-foreground')}
    >
      {running === null ? <Timer className="size-5" aria-hidden /> : <Square className="size-4" fill="currentColor" aria-hidden />}
    </button>
  )
  return (
    <div className={cn('grid items-center gap-2', COLS[layout])}>
      {set.kind ? (
        <span data-kind={set.kind} aria-label={KIND_NAMES[set.kind]} title={KIND_NAMES[set.kind]} className="text-center text-xs font-bold text-primary">
          {KIND_MARK[set.kind]}
        </span>
      ) : (
        <span className="num text-center text-sm text-muted-foreground">{n}</span>
      )}
      {layout === 'weight' && (
        <Field
          label={`${name} 무게`} value={set.weight ?? 0} format={num} normalize={clampWeight} inputMode="decimal" dim={set.done}
          onStep={dir => onPatch(cur => ({ weight: stepWeight(cur.weight ?? 0, dir, weightStep), auto: false }))}
          onCommit={weight => onPatch(() => ({ weight, auto: false }))}
        />
      )}
      {(layout === 'weight' || layout === 'reps') && (
        <Field
          label={`${name} 횟수`} value={set.reps ?? 1} format={num} normalize={clampReps} inputMode="numeric" dim={set.done}
          onStep={dir => onPatch(cur => ({ reps: clampReps((cur.reps ?? 1) + dir) }))}
          onCommit={reps => onPatch(() => ({ reps }))}
        />
      )}
      {layout === 'time' && (
        <Field
          label={`${name} 시간`} value={running ?? set.sec ?? 0} format={num} normalize={clampSec} inputMode="numeric" dim={set.done}
          readOnly={running !== null}
          onStep={dir => onPatch(cur => ({ sec: clampSec((cur.sec ?? 0) + dir * 5) }))}
          onCommit={sec => onPatch(() => ({ sec }))}
        />
      )}
      {layout === 'cardio' && (
        <>
          <Field
            label={`${name} 시간`} value={running ?? set.sec ?? 0} format={formatDuration} normalize={parseDuration} inputMode="text" dim={set.done}
            readOnly={running !== null} onCommit={sec => onPatch(() => ({ sec }))}
          />
          <Field
            label={`${name} 거리`} value={set.km} format={v => (v === null ? '' : String(v))} normalize={clampKm} inputMode="decimal" dim={set.done}
            placeholder="-" onCommit={km => onPatch(() => ({ km }))}
          />
        </>
      )}
      {(layout === 'time' || layout === 'cardio') && stopwatch}
      <button
        type="button"
        aria-label={`${name} 완료`}
        aria-pressed={set.done}
        onClick={onToggle}
        className={cn('grid size-12 place-items-center rounded-xl border-2', set.done ? 'border-ok bg-ok text-white' : 'text-transparent')}
      >
        <Check className="size-5" aria-hidden />
      </button>
    </div>
  )
}
