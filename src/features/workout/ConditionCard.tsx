import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { listConditions, saveCondition } from '@/db/condition'
import { assess, FEEL_LABELS, HRV_LABELS, HRVS, LEVEL_LABELS, parseScore, scoreComplete, type Condition, type Hrv, type Level } from '@/domain/condition'
import { cn } from '@/lib/utils'

const LEVEL_STYLE: Record<Level, string> = {
  good: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  normal: 'bg-surface-2 text-foreground',
  caution: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  low: 'bg-destructive/15 text-destructive',
}

const SCORES = [
  ['sleep', '수면 점수'],
  ['battery', '바디 배터리'],
  ['readiness', '준비 상태'],
] as const
type ScoreKey = (typeof SCORES)[number][0]

const toText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))

function ConditionDialog({ date, saved, previous, onClose }: { date: string; saved: Condition | null; previous: Condition[]; onClose: () => void }) {
  const [text, setText] = useState<Record<ScoreKey, string>>({ sleep: toText(saved?.sleep), battery: toText(saved?.battery), readiness: toText(saved?.readiness) })
  const [hrv, setHrv] = useState<Hrv | null>(saved?.hrv ?? null)
  const [feel, setFeel] = useState<Condition['feel']>(saved?.feel ?? null)
  const [error, setError] = useState('')
  const refs = useRef<(HTMLInputElement | null)[]>([])

  const draft: Condition = { date, sleep: parseScore(text.sleep), battery: parseScore(text.battery), readiness: parseScore(text.readiness), hrv, feel }
  const filled = Object.values(text).some(t => t.trim()) || hrv !== null || feel !== null
  const preview = filled ? assess(draft, previous) : null

  const type = (i: number, key: ScoreKey, value: string) => {
    const v = value.replace(/\D/g, '').slice(0, 3)
    setText(t => ({ ...t, [key]: v }))
    // 다 적으면 다음 칸으로, 마지막 칸이면 키보드를 내려 아래 버튼이 보이게 한다
    if (scoreComplete(v)) {
      const next = refs.current[i + 1]
      if (next) next.focus()
      else refs.current[i]?.blur()
    }
  }

  const save = async () => {
    for (const [key, label] of SCORES) {
      if (text[key].trim() && draft[key] === null) return setError(`${label}는 0~100 사이 숫자로 적어 주세요.`)
    }
    await saveCondition(draft)
    onClose()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>오늘 컨디션</DialogTitle>
          <DialogDescription>가민 아침 리포트 값을 옮겨 적으세요. 아는 칸만 적어도 됩니다.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          {SCORES.map(([key, label], i) => (
            <label key={key} className="flex flex-col gap-1 text-center text-xs font-medium">
              {label}
              <input
                ref={el => {
                  refs.current[i] = el
                }}
                autoFocus={i === 0 && !saved}
                inputMode="numeric"
                enterKeyHint={i < SCORES.length - 1 ? 'next' : 'done'}
                aria-label={label}
                placeholder="0~100"
                value={text[key]}
                onChange={e => type(i, key, e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    const next = refs.current[i + 1]
                    if (next) next.focus()
                    else e.currentTarget.blur()
                  }
                }}
                onFocus={e => e.target.select()}
                className="num h-14 w-full rounded-xl border bg-transparent text-center text-2xl font-bold outline-none placeholder:text-sm placeholder:font-normal focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          ))}
        </div>
        <div role="radiogroup" aria-label="HRV 상태" className="flex flex-col gap-1">
          <span className="text-xs font-medium">HRV 상태</span>
          <div className="grid grid-cols-4 gap-1.5">
            {HRVS.map(h => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={hrv === h}
                onClick={() => setHrv(x => (x === h ? null : h))}
                className={cn('h-12 rounded-xl border text-sm', hrv === h && 'border-primary bg-primary text-primary-foreground font-bold')}
              >
                {HRV_LABELS[h]}
              </button>
            ))}
          </div>
        </div>
        <div role="radiogroup" aria-label="몸 느낌" className="flex flex-col gap-1">
          <span className="text-xs font-medium">몸 느낌 (근육통·피로)</span>
          <div className="grid grid-cols-5 gap-1.5">
            {([1, 2, 3, 4, 5] as const).map(f => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={feel === f}
                aria-label={`${f} ${FEEL_LABELS[f]}`}
                onClick={() => setFeel(x => (x === f ? null : f))}
                className={cn('flex h-14 flex-col items-center justify-center rounded-xl border', feel === f && 'border-primary bg-primary text-primary-foreground')}
              >
                <span className="num text-lg font-bold leading-none">{f}</span>
                <span className="mt-0.5 text-[10px] leading-none">{FEEL_LABELS[f]}</span>
              </button>
            ))}
          </div>
        </div>
        {preview && (
          <p aria-live="polite" className={cn('rounded-xl px-3 py-2 text-sm', LEVEL_STYLE[preview.level])}>
            <b>{LEVEL_LABELS[preview.level]}</b> · {preview.title}
          </p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-12 text-base font-bold" onClick={() => void save()}>저장</Button>
      </DialogContent>
    </Dialog>
  )
}

/** 운동 탭 위의 "오늘 컨디션". 안 적었으면 적기 버튼, 적었으면 판정과 추천 */
export function ConditionCard({ date }: { date: string }) {
  const all = useLiveQuery(listConditions, [])
  const [open, setOpen] = useState(false)
  if (!all) return null
  const today = all.find(c => c.date === date) ?? null
  const previous = all.filter(c => c.date < date)
  const a = today ? assess(today, previous) : null
  return (
    <>
      {a ? (
        <button
          type="button"
          aria-label="오늘 컨디션 고치기"
          onClick={() => setOpen(true)}
          className={cn('flex flex-col gap-1 rounded-2xl px-4 py-3 text-left', LEVEL_STYLE[a.level])}
        >
          <span className="text-sm">
            <b>컨디션 {LEVEL_LABELS[a.level]}</b> · {a.title}
          </span>
          {a.advice.map(t => <span key={t} className="text-xs">{t}</span>)}
          {a.reasons.length > 0 && <span className="num text-xs opacity-80">{a.reasons.join(' · ')}</span>}
        </button>
      ) : (
        <Button variant="outline" className="h-12 justify-between" onClick={() => setOpen(true)}>
          <span className="font-semibold">오늘 컨디션 적기</span>
          <span className="text-xs text-muted-foreground">가민 값 · 10초</span>
        </Button>
      )}
      {open && <ConditionDialog date={date} saved={today} previous={previous} onClose={() => setOpen(false)} />}
    </>
  )
}
