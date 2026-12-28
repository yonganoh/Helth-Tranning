import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { recentItemsFor, updateExercise } from '@/db/repo'
import { liftFor } from '@/domain/form'
import { buildSets, METHOD_IDS, METHOD_NAMES, recommend, workingSets } from '@/domain/method'
import type { Exercise, MethodConfig, MethodId, SessionItem, SetEntry } from '@/domain/types'
import type { ItemsStore } from './itemsStore'

type NumberKey = Exclude<keyof MethodConfig, 'warmup' | 'step'>

/** 운동법마다 고칠 수 있는 숫자 */
const FIELDS: Record<MethodId, [NumberKey, string][]> = {
  top_backoff: [
    ['topMin', '탑세트 최소 횟수'], ['topMax', '탑세트 최대 횟수'], ['backoffSets', '백오프 세트 수'], ['backoffReps', '백오프 횟수'],
    ['backoffPct', '백오프 강도 (추정 최대 무게의 %)'],
  ],
  straight: [['sets', '세트 수'], ['repMin', '최소 횟수'], ['repMax', '최대 횟수']],
  drop: [['sets', '세트 수'], ['repMin', '최소 횟수'], ['repMax', '최대 횟수'], ['dropPct', '드랍마다 낮추는 비율 (%)'], ['drops', '드랍 횟수']],
  pyramid: [],
  five_by_five: [],
  rest_pause: [['repMax', '첫 세트 횟수'], ['rpTarget', '세 번의 횟수 합 목표']],
}

function ConfigDialog({ ex, method, config, locked, onSaved, onClose }: {
  ex: Exercise; method: MethodId; config: MethodConfig
  /** 이미 한 세트가 있어서 오늘 세트는 다시 짜지 않는다 */
  locked: boolean
  onSaved: (next: MethodConfig) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries([...FIELDS[method].map(([k]) => [k, String(config[k])]), ['step', config.step === null ? '' : String(config.step)]]),
  )
  const [warmup, setWarmup] = useState(config.warmup)
  const [error, setError] = useState('')

  const save = async () => {
    const next: Partial<MethodConfig> = { ...ex.methodConfig, warmup }
    const counts: NumberKey[] = ['topMin', 'topMax', 'backoffSets', 'backoffReps', 'sets', 'repMin', 'repMax', 'drops', 'rpTarget']
    for (const [key, label] of FIELDS[method]) {
      const n = Number(draft[key].replace(',', '.'))
      if (!Number.isFinite(n) || n <= 0) return setError(`${label}는 0보다 큰 숫자로 적어 주세요.`)
      if (key === 'dropPct' && n >= 100) return setError('드랍 비율은 100%보다 작아야 합니다.')
      if (key === 'backoffPct' && n > 100) return setError('백오프 강도는 100%를 넘을 수 없습니다.')
      next[key] = counts.includes(key) ? Math.max(1, Math.round(n)) : n
    }
    const step = draft.step.trim() === '' ? null : Number(draft.step.replace(',', '.'))
    if (step !== null && (!Number.isFinite(step) || step <= 0)) return setError('올리는 폭은 0보다 큰 숫자로 적거나 비워 두세요.')
    next.step = step
    // 이 창에 함께 보이는 최소·최대만 서로 비교한다
    const shown = FIELDS[method].map(([k]) => k)
    const pair = (lo: NumberKey, hi: NumberKey) => shown.includes(lo) && shown.includes(hi) && (next[lo] as number) > (next[hi] as number)
    if (pair('topMin', 'topMax') || pair('repMin', 'repMax')) return setError('최소 횟수가 최대 횟수보다 클 수 없습니다.')
    await updateExercise(ex.id, { methodConfig: next })
    onSaved({ ...config, ...next })
    onClose()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>운동법 설정</DialogTitle>
          <DialogDescription>
            {ex.name} · {METHOD_NAMES[method]}. 여기서 바꾼 값은 이 종목에만 적용됩니다. {locked ? '이미 한 세트가 있어서 오늘 세트는 그대로 두고 다음에 세트를 짤 때 씁니다.' : '저장하면 아래 세트를 이 값으로 다시 짭니다.'}
          </DialogDescription>
        </DialogHeader>
        {FIELDS[method].map(([key, label]) => (
          <label key={key} className="flex flex-col gap-1 text-sm">
            {label}
            <Input inputMode="decimal" value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} className="num h-11" />
          </label>
        ))}
        <label className="flex flex-col gap-1 text-sm">
          올리고 내리는 폭 (kg)
          <Input inputMode="decimal" placeholder="비우면 설정의 무게 증감 단위" value={draft.step} onChange={e => setDraft(d => ({ ...d, step: e.target.value }))} className="num h-11" />
        </label>
        {method === 'top_backoff' && (
          <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
            <span>워밍업 세트 넣기</span>
            <Switch aria-label="워밍업 세트 넣기" checked={warmup} onCheckedChange={setWarmup} />
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>취소</Button>
          <Button className="h-11" onClick={() => void save()}>저장</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface Props {
  store: ItemsStore
  itemIndex: number
  item: SessionItem
  ex: Exercise
  config: MethodConfig
  step: number
  /** 설정의 무게 증감 단위 (종목에 따로 정한 폭이 없을 때 쓴다) */
  weightStep: number
  /** 세트를 통째로 바꾼다 */
  onReplaceSets: (sets: SetEntry[]) => void
}

/** 메인 종목 위에 붙는 운동법 선택과 추천 무게 */
export function MainPanel({ store, itemIndex, item, ex, config, step, weightStep, onReplaceSets }: Props) {
  const recent = useLiveQuery(() => recentItemsFor(ex.id, 6), [ex.id])
  const [configuring, setConfiguring] = useState(false)
  if (!recent) return null

  // 맨몸 종목은 운동법 없이 "지난번보다 한 번 더"만 제안한다
  if (ex.mode === 'reps') {
    const best = recent[0] ? Math.max(...workingSets(recent[0].sets).map(s => s.reps ?? 0)) : null
    return (
      <section aria-label="추천" className="rounded-xl bg-accent p-3 text-sm">
        {best === null ? '처음 하는 종목이라 추천할 기록이 없습니다.' : `지난번 최고 ${best}회. 오늘은 ${best + 1}회를 노려 보세요.`}
      </section>
    )
  }

  const method = item.method ?? 'top_backoff'
  const rec = recommend(method, config, recent, step)
  const lift = liftFor(ex.id, ex.name)
  const big = lift === 'deadlift' || lift === 'squat'
  const anyDone = item.sets.some(s => s.done)
  const current = Math.max(0, ...item.sets.filter(s => s.kind !== 'warmup').map(s => s.weight ?? 0))

  const changeMethod = async (next: MethodId) => {
    await store.update(items => items.map((it, i) => (i === itemIndex ? { ...it, method: next } : it)))
    await updateExercise(ex.id, { method: next })
    // 아직 한 세트도 안 했으면 새 운동법대로 세트를 다시 깐다. 이미 한 세트가 있으면 건드리지 않는다
    if (!anyDone) onReplaceSets(buildSets(next, config, recommend(next, config, recent, step).weight ?? current, step, big))
  }

  /** 운동법 설정을 저장하면 세트 수·횟수·백오프 무게가 바로 바뀐다. 이미 한 세트가 있으면 건드리지 않는다 */
  const applyConfig = (next: MethodConfig) => {
    if (anyDone) return
    const nextStep = next.step ?? weightStep
    onReplaceSets(buildSets(method, next, recommend(method, next, recent, nextStep).weight ?? current, nextStep, big))
  }

  return (
    <section aria-label="추천" className="flex flex-col gap-2 rounded-xl bg-accent p-3">
      <div className="flex items-center gap-2">
        <select
          aria-label="운동법"
          value={method}
          onChange={e => void changeMethod(e.target.value as MethodId)}
          className="h-11 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
        >
          {METHOD_IDS.map(id => <option key={id} value={id}>{METHOD_NAMES[id]}</option>)}
        </select>
        <Button variant="outline" className="h-11 shrink-0 bg-background" onClick={() => setConfiguring(true)}>운동법 설정</Button>
      </div>
      {rec.weight !== null && (
        <p className="num text-base font-bold">
          추천 {method === 'top_backoff' ? '탑세트' : '무게'} {rec.weight}kg
        </p>
      )}
      <p className="text-sm">{rec.reason}</p>
      {method === 'top_backoff' && <p className="text-xs text-muted-foreground">세트를 채우면 쉬는 시간도 무게·횟수에 맞춰 들어갑니다. 실패·RIR을 적으면 다시 맞추고, 직접 고친 시간은 그대로 둡니다.</p>}
      {!anyDone && (
        <Button className="h-11" onClick={() => onReplaceSets(buildSets(method, config, rec.weight ?? current, step, big))}>
          {rec.weight !== null ? '추천대로 채우기' : '이 무게로 세트 짜기'}
        </Button>
      )}
      {configuring && <ConfigDialog ex={ex} method={method} config={config} locked={anyDone} onSaved={applyConfig} onClose={() => setConfiguring(false)} />}
    </section>
  )
}

/** 접힌 메인 카드에 한 줄로 보이는 추천 */
export function MainHint({ item, ex, config, step }: { item: SessionItem; ex: Exercise; config: MethodConfig; step: number }) {
  const recent = useLiveQuery(() => recentItemsFor(ex.id, 6), [ex.id])
  if (!recent || ex.mode !== 'weight_reps') return null
  const method = item.method ?? 'top_backoff'
  const rec = recommend(method, config, recent, step)
  if (rec.weight === null) return null
  return <span className="num text-primary">추천 {method === 'top_backoff' ? '탑' : ''} {rec.weight}kg</span>
}
