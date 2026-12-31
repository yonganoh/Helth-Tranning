import { Check, Square, Timer } from 'lucide-react'
import { useRef, useState } from 'react'
import { clampKm, clampReps, clampSec, formatDuration, kgToLb, parseDuration, parseRest, parseWeight, withReps } from '@/domain/session'
import { KIND_NAMES } from '@/domain/method'
import type { DragHandle } from './SortableCards'
import type { RecordMode, SetEntry, SetKind } from '@/domain/types'
import { cn } from '@/lib/utils'

interface FieldProps<T> {
  label: string
  value: T
  format: (value: T) => string
  /** 잘못 적었으면 null을 돌려주고, 칸은 이전 값으로 돌아간다 */
  normalize: (raw: string) => T | null
  /** 고치는 동안 칸에 보일 글자 (없으면 format) */
  editFormat?: (value: T) => string
  onCommit: (value: T) => void
  inputMode: 'decimal' | 'numeric' | 'text'
  dim: boolean
  readOnly?: boolean
  placeholder?: string
  small?: boolean
}

function Field<T>({ label, value, format, normalize, editFormat, onCommit, inputMode, dim, readOnly, placeholder, small }: FieldProps<T>) {
  const shown = format(value)
  const [text, setText] = useState(shown)
  // 저장된 값이 바뀌었을 때만 칸을 맞춘다. 효과(effect)로 맞추면 막 입력한 글자를 덮어쓸 수 있다
  const [synced, setSynced] = useState(shown)
  // 고치는 중인 칸은 덮어쓰지 않는다. 방금 저장한 값이 늦게 돌아와 막 지운 글자를 되살리는 일을 막는다
  const [editing, setEditing] = useState(false)
  // 눌렀을 때 다른 단위로 바꿔 보여 준 글자. 그대로 나가면 저장하지 않는다
  const focusText = useRef<string | null>(null)
  if (shown !== synced) {
    setSynced(shown)
    if (!editing || readOnly) setText(shown)
  }
  return (
    <div className={cn('flex h-11 items-center rounded-xl bg-surface-2 px-1 shadow-well', dim && 'opacity-60')}>
      <input
        aria-label={label}
        inputMode={inputMode}
        value={text}
        readOnly={readOnly}
        placeholder={placeholder}
        onChange={e => setText(e.target.value)}
        onFocus={e => {
          setEditing(true)
          const el = e.target
          if (editFormat && !readOnly) {
            el.value = editFormat(value)
            setText(el.value)
            focusText.current = el.value
          }
          el.select()
        }}
        onBlur={() => {
          setEditing(false)
          if (readOnly) return
          // 눌렀다가 그대로 나가면 값을 건드리지 않는다 (lb로 보여 준 값을 다시 kg으로 바꾸면 62.5가 62.51이 된다)
          if (focusText.current !== null && text === focusText.current) {
            focusText.current = null
            return setText(shown)
          }
          focusText.current = null
          const next = normalize(text)
          if (next === null) return setText(shown)
          setText(format(next))
          if (format(next) !== shown) onCommit(next)
        }}
        className={cn(
          'num w-full min-w-0 bg-transparent p-0 text-center font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground',
          small ? 'text-sm' : 'text-base',
        )}
      />
    </div>
  )
}

// 360px 폭 폰에서도 "102.5"와 세 자리 횟수가 잘리지 않게 폭을 나눈다
const COLS = {
  weight: 'grid-cols-[40px_1.2fr_1fr_52px_44px]',
  assist: 'grid-cols-[40px_1.2fr_1fr_52px_44px]',
  reps: 'grid-cols-[40px_1fr_52px_44px]',
  time: 'grid-cols-[40px_1fr_52px_44px_44px]',
  cardio: 'grid-cols-[28px_1fr_1fr_44px_44px]',
}
// 계획에는 완료·재기 칸이 없다
const PLAN_COLS: Record<keyof typeof COLS, string> = {
  weight: 'grid-cols-[40px_1.2fr_1fr_52px]',
  assist: 'grid-cols-[40px_1.2fr_1fr_52px]',
  reps: 'grid-cols-[40px_1fr_52px]',
  time: 'grid-cols-[40px_1fr_52px]',
  cardio: 'grid-cols-[28px_1fr_1fr]',
}

/** 종류 칸에 적는 짧은 이름 */
export const KIND_SHORT: Record<SetKind, string> = { warmup: '웜업', top: '탑', backoff: '백오프', drop: '드랍', rest_pause: 'R-P' }

export type Layout = keyof typeof COLS

export function layoutFor(mode: RecordMode, withWeight: boolean): Layout {
  if (mode === 'time') return 'time'
  if (mode === 'time_distance') return 'cardio'
  if (mode === 'assist_reps') return 'assist'
  return mode === 'weight_reps' || withWeight ? 'weight' : 'reps'
}

/** 세트 줄 위에 한 번만 보이는 칸 이름. 단위는 여기에만 적어 숫자 칸을 넓게 쓴다 */
export function SetHeader({ layout, distanceUnit, planning = false }: { layout: Layout; distanceUnit: string; planning?: boolean }) {
  const names: Record<Layout, string[]> = {
    weight: ['종류', '무게 (kg)', '횟수', '휴식', '완료'],
    assist: ['종류', '보조 (kg)', '횟수', '휴식', '완료'],
    reps: ['종류', '횟수', '휴식', '완료'],
    time: ['종류', '시간 (초)', '휴식', '재기', '완료'],
    cardio: ['', '시간 (분:초)', `거리 (${distanceUnit})`, '재기', '완료'],
  }
  return (
    <div className={cn('grid gap-1.5 text-center text-[11px] text-muted-foreground', (planning ? PLAN_COLS : COLS)[layout])}>
      {names[layout].filter(n => !planning || (n !== '완료' && n !== '재기')).map((n, i) => <span key={i}>{n}</span>)}
    </div>
  )
}

interface Props {
  index: number
  layout: Layout
  set: SetEntry
  /** 이 세트 뒤에 쉬는 초 (세트에 적은 값, 없으면 종목 값) */
  restSec: number
  /** 이 줄에서 스톱워치가 돌고 있으면 지금까지 흐른 초 */
  running: number | null
  onPatch: (change: (set: SetEntry) => Partial<SetEntry>) => void
  onKind: () => void
  onToggle: () => void
  onStopwatch: () => void
  /** 계획이면 완료·스톱워치 칸을 그리지 않는다 */
  planning?: boolean
  /** 무게를 lb로 적는다. 칸에는 kg으로, 고치는 동안에는 lb로 보인다 */
  lbInput?: boolean
  /** 이 세트를 부르는 이름 (워밍업을 뺀 번호. 예: "1세트", "워밍업"). 없으면 줄 순서 */
  setName?: string
  /** 길게 눌러 끌어 순서를 바꾼다. 줄 어디나 되지만 글자를 고치는 칸은 뺀다 */
  dragHandle?: DragHandle
}

/** 입력 칸을 길게 누르는 것은 글자 고르기로 남겨 둔다 */
const outsideInputs = (handle: DragHandle): DragHandle =>
  Object.fromEntries(Object.entries(handle).map(([name, fn]) => [name, (e: React.SyntheticEvent) => {
    if (!(e.target instanceof HTMLInputElement)) (fn as (e: React.SyntheticEvent) => void)(e)
  }]))

export function SetRow({ index, layout, set, restSec, running, onPatch, onKind, onToggle, onStopwatch, planning = false, lbInput = false, setName, dragHandle }: Props) {
  const n = index + 1
  const failed = Boolean(set.failed)
  const name = layout === 'cardio' ? `${n}번` : (setName ?? `${n}세트`)
  // 번호 칸: 워밍업은 W, 나머지는 워밍업을 뺀 번호
  const shown = set.kind === 'warmup' ? 'W' : name.replace(/세트$/, '')
  const num = String
  const stopwatch = (
    <button
      type="button"
      aria-label={`${name} 스톱워치 ${running === null ? '시작' : '멈춤'}`}
      onClick={onStopwatch}
      className={cn('grid size-11 place-items-center rounded-xl border-2', running !== null && 'border-primary bg-primary text-primary-foreground')}
    >
      {running === null ? <Timer className="size-5" aria-hidden /> : <Square className="size-4" fill="currentColor" aria-hidden />}
    </button>
  )
  return (
    <div {...(dragHandle && outsideInputs(dragHandle))} className={cn('grid touch-manipulation items-center gap-1.5 select-none [-webkit-touch-callout:none]', (planning ? PLAN_COLS : COLS)[layout])}>
      {layout === 'cardio' ? (
        <span className="num text-center text-sm text-muted-foreground">{n}</span>
      ) : (
        <button
          type="button"
          aria-label={`${name} 종류: ${failed ? '실패' : set.kind ? KIND_NAMES[set.kind] : '일반'}`}
          data-kind={set.kind}
          onClick={onKind}
          className={cn(
            'flex h-11 flex-col items-center justify-center rounded-xl border text-xs font-bold',
            set.kind === 'warmup' && 'text-muted-foreground',
            set.kind && set.kind !== 'warmup' && 'border-primary text-primary',
            failed && 'border-destructive bg-destructive/10 text-destructive',
          )}
        >
          {failed ? (
            <span className="flex flex-col leading-tight">
              실패
              {set.kind && <span className="text-[10px] font-normal">{KIND_SHORT[set.kind]}</span>}
            </span>
          ) : set.kind === 'warmup' ? <span className="text-sm font-bold">W</span> : set.kind ? KIND_SHORT[set.kind] : <span className="num text-sm font-normal">{shown}</span>}
          {set.rir !== undefined && <span className="num -mt-1 text-[10px] font-semibold text-primary">R{set.rir}</span>}
        </button>
      )}
      {(layout === 'weight' || layout === 'assist') && (
        <Field
          label={layout === 'assist' ? `${name} 보조 무게` : `${name} 무게`} value={set.weight ?? 0} format={num} normalize={raw => parseWeight(raw, lbInput)} inputMode="decimal" dim={set.done}
          editFormat={lbInput ? kg => String(kgToLb(kg)) : undefined}
          onCommit={weight => onPatch(() => ({ weight, auto: false }))}
        />
      )}
      {(layout === 'weight' || layout === 'assist' || layout === 'reps') && (
        <div className="relative">
          <Field
            label={`${name} 횟수`} value={set.reps ?? 1} format={num} normalize={clampReps} inputMode="numeric" dim={set.done}
            onCommit={reps => onPatch(s => (planning ? { reps } : withReps(s, reps)))}
          />
          {failed && set.target !== undefined && (
            <s aria-label={`${name} 계획 ${set.target}회`} className="num pointer-events-none absolute left-1.5 top-0.5 text-[11px] font-semibold text-muted-foreground">
              {set.target}
            </s>
          )}
        </div>
      )}
      {layout === 'time' && (
        <Field
          label={`${name} 시간`} value={running ?? set.sec ?? 0} format={num} normalize={clampSec} inputMode="numeric" dim={set.done}
          readOnly={running !== null} onCommit={sec => onPatch(() => ({ sec }))}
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
      {layout !== 'cardio' && (
        <Field
          label={`${name} 휴식`} value={restSec} format={formatDuration} editFormat={String} normalize={parseRest} inputMode="numeric" dim={set.done} small
          onCommit={sec => onPatch(() => ({ restSec: sec }))}
        />
      )}
      {!planning && (layout === 'time' || layout === 'cardio') && stopwatch}
      {!planning && <button
        type="button"
        aria-label={`${name} 완료`}
        aria-pressed={set.done}
        onClick={onToggle}
        className={cn('grid size-11 place-items-center rounded-xl border-2', set.done ? 'border-ok bg-ok text-white' : 'text-transparent')}
      >
        <Check className="size-5" aria-hidden />
      </button>}
    </div>
  )
}
