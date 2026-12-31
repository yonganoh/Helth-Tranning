import { ChevronDown, ChevronUp, MoreVertical } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useBodyWeightAt, useExercisesMap, useSettings } from '@/db/hooks'
import { assistedLoad } from '@/domain/body'
import { liftFor } from '@/domain/form'
import { groupOf, linkWithNext, supersetLabels, supersetStep, unlinkGroup } from '@/domain/superset'
import { dateKey } from '@/domain/date'
import { recentSetsFor, updateExercise, withMain } from '@/db/repo'
import { bestOf, roundDownTo, weightForReps } from '@/domain/rm'
import { movedIndex, SortableCard, SortableCards, type DragHandle } from './SortableCards'
import { DEFAULT_METHOD_CONFIG, KIND_NAMES, syncBackoffs } from '@/domain/method'
import { exerciseImageUrls } from '@/domain/muscles'
import { defaultRestMax, effectiveRest, MIN_REST_SEC, restMaxOf } from '@/domain/rest'
import { applyKind, countedSets, setNames, formatDuration, formatWeight, parseRest, restAfter, restOf } from '@/domain/session'
import type { Exercise, SetEntry, SetKind } from '@/domain/types'
import { primeAudio } from '@/lib/alarm'
import { cn } from '@/lib/utils'
import { ExerciseInfo } from './ExerciseInfo'
import { MainHint, MainPanel } from './MainPanel'
import { MemoField } from './MemoField'
import { RangeDialog } from './RangeDialog'
import { RmDialog } from './RmDialog'
import { RecentSetsDialog } from './RecentSetsDialog'
import { layoutFor, SetHeader, SetRow } from './SetRow'
import type { ItemsStore } from './itemsStore'
import type { Stopwatch } from './useStopwatch'

function Thumb({ ex, color, onClick }: { ex: Exercise; color: string; onClick: () => void }) {
  // 0: 첫 주소, 1: 예비 주소, 2: 둘 다 실패 → 부위 색 바탕에 첫 글자
  const [attempt, setAttempt] = useState(0)
  const path = ex.images[0]
  return (
    <button
      type="button"
      aria-label={`${ex.name} 자세 보기`}
      onClick={onClick}
      className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-lg font-bold text-white"
      style={!path || attempt >= 2 ? { background: color } : undefined}
    >
      {path && attempt < 2 ? (
        <img
          src={exerciseImageUrls(path)[attempt]}
          alt=""
          crossOrigin="anonymous"
          onError={() => setAttempt(n => Math.max(n, attempt + 1))}
          className="size-full object-cover"
        />
      ) : (
        ex.name.slice(0, 1)
      )}
    </button>
  )
}

/** 어시스트 종목: 체중에서 보조 무게를 뺀 실제 무게를 세트마다 보여 준다 */
function AssistNote({ bodyWeight, sets }: { bodyWeight: number | null; sets: SetEntry[] }) {
  if (bodyWeight === null) {
    return <p className="text-xs text-muted-foreground">신체 탭에 몸무게를 적으면 실제 무게(체중 − 보조)로 계산합니다.</p>
  }
  const loads = sets.map(s => formatWeight(assistedLoad(bodyWeight, s.weight ?? 0)))
  return (
    <p className="text-xs text-muted-foreground" aria-label="실제 무게">
      체중 {formatWeight(bodyWeight)}kg − 보조 = 실제 <span className="font-semibold text-foreground">{loads.join(' · ')}kg</span>
    </p>
  )
}

const KIND_CHOICES: (SetKind | null)[] = [null, 'warmup', 'top', 'backoff', 'drop']

interface Props {
  store: ItemsStore
  itemIndex: number
  /** 그 운동(계획)의 날짜. 어시스트 종목의 실제 무게(체중 − 보조)를 그날 체중으로 계산한다. 없으면 오늘 */
  date?: string
  /** 끝난 운동을 고치는 중이면 휴식 타이머와 추천을 띄우지 않는다 */
  /** live: 지금 하는 운동, edit: 끝난 운동 고치기, plan: 계획 (완료·휴식·스톱워치 없음) */
  mode: 'live' | 'edit' | 'plan'
  expanded: boolean
  onExpand: (open: boolean) => void
  stopwatch?: Stopwatch
  /** 돌고 있는 스톱워치를 멈추고 잰 시간을 적는다. 멈춘 줄을 돌려준다 */
  commitStopwatch?: () => { item: number; index: number } | null
  onRestStart?: (sec: number, from?: { item: number; index: number }) => void
  /** 돌고 있는 휴식이 이 종목의 세트 뒤 휴식이면 그 정보 */
  restSource?: { index: number; sec: number } | null
  /** 그 세트의 휴식 값이 바뀌었을 때 새 값(초)을 알린다 */
  onRestRetarget?: (sec: number) => void
  /** 세트 순서를 바꿨다. 휴식을 시작한 세트의 자리도 따라 바꾼다 */
  onRestSetMoved?: (map: (index: number) => number) => void
  onRestStop?: () => void
  /** 이 종목의 세트를 모두 완료했다 */
  onAllDone?: () => void
  /** 슈퍼세트에서 세트를 끝낸 뒤 다음에 펼칠 종목 */
  onOpen?: (index: number) => void
  /** 이름 옆에 붙는 작은 표시 (계획 화면의 「불러옴」) */
  badge?: string
  /** 루틴에서 불러온 종목이면 휴식 값은 이 루틴에만 저장된다 (종목 기본 휴식은 건드리지 않는다) */
  fromRoutine?: boolean
  onMove: (dir: 1 | -1) => void
  /** 길게 눌러 끌어 옮기기 (카드 머리에 붙인다) */
  dragHandle?: DragHandle
  onRemove: () => void
  isFirst: boolean
  isLast: boolean
}

export function ExerciseCard({
  store, itemIndex, date, mode, expanded, onExpand, stopwatch, commitStopwatch = () => null, onRestStart = () => {}, onRestStop = () => {}, restSource = null, onRestRetarget = () => {}, onRestSetMoved = () => {}, onAllDone = () => {}, onOpen = () => {},
  onMove, onRemove, isFirst, isLast, badge, dragHandle, fromRoutine = false,
}: Props) {
  const settings = useSettings()
  const navigate = useNavigate()
  const exercises = useExercisesMap()
  const bodyWeightAt = useBodyWeightAt()
  const item = store.items[itemIndex]
  const editing = mode !== 'live'
  const planning = mode === 'plan'
  const ex = item ? exercises.get(item.exerciseId) : undefined
  const [restDraft, setRestDraft] = useState<string | null>(null)
  const [maxDraft, setMaxDraft] = useState<string | null>(null)
  const [showInfo, setShowInfo] = useState(false)
  const [showRm, setShowRm] = useState(false)
  const [recentOpen, setRecentOpen] = useState(false)
  const [rangeOpen, setRangeOpen] = useState(false)
  /** 추천 무게를 보여 줄 세트: 방금 고친 세트, 없으면 다음에 할 세트 */
  const [hintFor, setHintFor] = useState<number | null>(null)
  const weighted = ex?.mode === 'weight_reps'
  const history = useLiveQuery(() => (weighted && ex ? recentSetsFor(ex.id, 10) : Promise.resolve([])), [ex?.id, weighted])
  const [menu, setMenu] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [kindFor, setKindFor] = useState<number | null>(null)

  // 휴식 중에 그 세트 휴식 칸이나 종목 기본 휴식을 바꾸면 돌고 있는 타이머도 바뀐 만큼 움직인다
  const sourceIndex = restSource?.index ?? null
  const liveRest = item && ex && sourceIndex !== null && sourceIndex < item.sets.length ? restAfter(item.sets, sourceIndex, effectiveRest(ex, settings), restMaxOf(ex)) : null
  // 세트를 옮기는 순간에는 순서와 자리 번호가 잠깐 어긋난다. 그 사이의 값으로 타이머를 움직이지 않는다
  const moving = useRef(false)
  useEffect(() => {
    moving.current = false
  }, [item?.sets])
  useEffect(() => {
    if (!moving.current && liveRest !== null && restSource && liveRest !== restSource.sec) onRestRetarget(liveRest)
  }, [liveRest, restSource, onRestRetarget])

  if (!item || !ex) return null


  const exRest = effectiveRest(ex, settings)
  const restMax = restMaxOf(ex)
  const methodConfig = { ...DEFAULT_METHOD_CONFIG, ...ex.methodConfig }
  const step = methodConfig.step ?? settings.weightStep
  const canBeMain = ex.mode === 'weight_reps' || ex.mode === 'reps'
  const isCardio = ex.mode === 'time_distance'
  const formLift = liftFor(ex.id, ex.name)
  const withWeight = item.sets.some(s => s.weight !== null)
  const layout = layoutFor(ex.mode, withWeight)
  const doneCount = item.sets.filter(s => s.done).length
  const names = setNames(item.sets)
  const myRunning = stopwatch && stopwatch.item === itemIndex ? stopwatch.index : null

  // 횟수에 맞는 추천 무게 (최근 기록 중 가장 센 세트의 추정 1RM 기준). 메인 종목은 운동법 추천이 따로 있어 뺀다
  const best = weighted && !item.main && mode !== 'edit' ? bestOf([...(history ?? []), ...item.sets.map(set => ({ set, date: null }))]) : null
  const hintable = (k: number) => {
    const s = item.sets[k]
    return s !== undefined && !s.done && (s.kind === undefined || s.kind === 'top')
  }
  const hintIndex = best === null ? -1 : hintFor !== null && hintable(hintFor) ? hintFor : item.sets.findIndex((_, k) => hintable(k))
  const hintSet = hintIndex >= 0 ? item.sets[hintIndex] : undefined
  const hintReps = hintSet?.reps ?? 0
  const hintWeight = best && hintSet && hintReps >= 1 && hintReps <= 15 ? roundDownTo(weightForReps(best.oneRM, hintReps), step) : null
  const showHint = hintWeight !== null && hintWeight > 0 && hintWeight !== hintSet?.weight

  // 화면에 보이는 값이 아니라 저장된 최신 값에서 고친다 (연달아 눌러도 누락이 없다)
  const patchSets = (fn: (sets: SetEntry[]) => SetEntry[]) =>
    // 탑세트를 마친 상태면, 무게·횟수를 고칠 때마다 손대지 않은 백오프 무게를 다시 맞춘다
    store.update(items =>
      items.map((it, i) => (i === itemIndex ? { ...it, sets: syncBackoffs(fn(it.sets.map(s => ({ ...s }))), methodConfig, step) } : it)),
    )
  const patchSet = (i: number, fn: (set: SetEntry) => Partial<SetEntry>) =>
    patchSets(sets => sets.map((s, k) => (k === i ? { ...s, ...fn(s) } : s)))

  const allDoneAfter = (i: number) => item.sets.every((s, k) => (k === i ? true : s.done))

  /** 저장이 끝난 뒤의 최신 세트. 방금 고친 휴식·완료가 들어 있다 */
  const latestSets = async () => (await store.read())[itemIndex]?.sets ?? item.sets

  const label = supersetLabels(store.items)[itemIndex]
  const [groupStart, groupEnd] = groupOf(store.items, itemIndex)
  const grouped = label !== null

  /**
   * 슈퍼세트: 묶음의 다음 종목으로 쉬지 않고 넘어가고, 한 바퀴가 끝나면 쉰다.
   * 묶음을 다 했으면 묶음 뒤의 남은 종목을 펼친다
   */
  const supersetAfter = async (i: number, sets: SetEntry[]) => {
    const items = await store.read()
    const step = supersetStep(items, itemIndex, i)
    if (step.rest) restFor(i, sets)
    else onRestStop()
    if (step.open !== null) return onOpen(step.open)
    const [, b] = groupOf(items, itemIndex)
    const after = items.findIndex((it, k) => k > b && it.sets.some(x => !x.done))
    const any = items.findIndex(it => it.sets.some(x => !x.done))
    onOpen(after >= 0 ? after : any >= 0 ? any : itemIndex)
  }

  const restFor = (i: number, sets = item.sets) => {
    const sec = restAfter(sets, i, exRest, restMax)
    if (sec === null) onRestStop()
    else onRestStart(sec, { item: itemIndex, index: i })
  }


  const toggle = (i: number) => {
    primeAudio()
    // 재는 중인 줄의 완료를 누르면 잰 시간을 적고 끝낸다
    if (myRunning === i) {
      commitStopwatch()
      if (!editing && !isCardio) restFor(i)
      if (allDoneAfter(i)) onAllDone()
      return
    }
    const done = !item.sets[i].done
    void (async () => {
      // 저장이 끝난 최신 값으로 판단한다. 휴식 칸을 고치자마자 눌러도, 두 세트를 빠르게 눌러도 맞다
      await patchSet(i, () => ({ done }))
      const sets = await latestSets()
      if (grouped && done && !editing && !isCardio) return supersetAfter(i, sets)
      if (done && sets.every(x => x.done)) onAllDone()
      if (editing || isCardio) return
      // 돌고 있는 휴식을 시작한 세트를 풀었을 때만 휴식을 멈춘다. 다른 세트를 잘못 눌렀다 풀어도 알람은 그대로다
      if (!done) {
        if (restSource?.index === i) onRestStop()
        return
      }
      restFor(i, sets)
    })()
  }

  // 재던 줄을 멈춰 시간을 적고 완료로 표시한다. 다른 줄을 눌렀으면 그 줄을 새로 잰다
  const toggleStopwatch = (i: number) => {
    const stopped = commitStopwatch()
    if (stopped && stopped.item === itemIndex) {
      if (!editing && !isCardio) restFor(stopped.index)
      if (stopped.index === i && allDoneAfter(i)) onAllDone()
    }
    if (!stopped || stopped.item !== itemIndex || stopped.index !== i) {
      primeAudio()
      stopwatch?.start(itemIndex, i)
    }
  }

  const removeLastSet = () => {
    if (myRunning === item.sets.length - 1) stopwatch?.discard()
    patchSets(sets => sets.slice(0, -1))
  }

  /** from 자리의 세트를 to 자리로. 스톱워치가 도는 동안에는 옮기지 않는다 (잰 시간이 다른 줄에 적히지 않게) */
  const moveSet = (from: number, to: number) => {
    moving.current = true
    if (restSource) onRestSetMoved(k => movedIndex(k, from, to))
    setHintFor(null)
    void patchSets(sets => {
      const next = [...sets]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  /** 고른 날의 세트를 깐다. 이미 완료한 세트는 앞에 그대로 두고 그 뒤를 바꾼다 */
  const loadRecent = (recent: SetEntry[]) => {
    setHintFor(null)
    void store.update(items => items.map((it, i) => {
      if (i !== itemIndex) return it
      const { progressed: _progressed, ...rest } = it
      const done = it.sets.filter(s => s.done)
      return { ...rest, sets: [...done, ...recent.slice(done.length)] }
    }))
  }

  const kindChoices = item.sets.some(s => s.kind === 'rest_pause') || item.method === 'rest_pause' ? [...KIND_CHOICES, 'rest_pause' as const] : KIND_CHOICES
  const menuAction = (fn: () => void) => () => {
    setMenu(false)
    fn()
  }

  return (
    <section
      aria-label={ex.name}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-3',
        expanded && 'border-primary/40',
        // 슈퍼세트 묶음은 왼쪽 굵은 줄로 잇고, 카드 사이 틈을 줄인다
        grouped && 'border-l-4 border-l-primary',
        grouped && itemIndex > groupStart && '-mt-2 rounded-t-md',
        grouped && itemIndex < groupEnd && 'rounded-b-md',
      )}
    >
      <div {...dragHandle} className="flex touch-manipulation items-center gap-3 select-none [-webkit-touch-callout:none]">
        <Thumb ex={ex} color={settings.partColors[ex.part]} onClick={() => setShowInfo(true)} />
        <button type="button" onClick={() => onExpand(!expanded)} className="flex min-w-0 flex-1 flex-col items-start text-left">
          <h2 className="line-clamp-2 text-base leading-snug font-bold">{ex.name}</h2>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {label && <span aria-label={`슈퍼세트 ${label}`} className="rounded-full border border-primary px-2 py-0.5 text-[11px] font-bold text-primary">{label}</span>}
            {item.main && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">메인</span>}
            <span style={{ color: settings.partColors[ex.part] }}>{settings.partNames[ex.part]}</span>
            {/* 워밍업은 세트 수에 넣지 않는다 */}
            <span className="num">{countedSets(item.sets).filter(s => s.done).length}/{countedSets(item.sets).length}{isCardio ? '번' : '세트'}</span>
            {badge && <span className="rounded-full border px-2 py-0.5 text-[11px]">{badge}</span>}
            {item.main && mode !== 'edit' && !expanded && <MainHint item={item} ex={ex} config={methodConfig} step={step} />}
          </span>
        </button>
        <button
          type="button"
          aria-label={expanded ? `${ex.name} 접기` : `${ex.name} 펼치기`}
          aria-expanded={expanded}
          onClick={() => onExpand(!expanded)}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground"
        >
          {expanded ? <ChevronUp className="size-5" aria-hidden /> : <ChevronDown className="size-5" aria-hidden />}
        </button>
        <button
          type="button"
          aria-label={`${ex.name} 메뉴`}
          onClick={() => setMenu(true)}
          className="-ml-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground"
        >
          <MoreVertical className="size-5" aria-hidden />
        </button>
      </div>
      <RecentSetsDialog ex={ex} doneCount={doneCount} open={recentOpen} onOpenChange={setRecentOpen} onPick={loadRecent} />
      <ExerciseInfo exerciseId={showInfo ? ex.id : null} onClose={() => setShowInfo(false)} />
      {ex.mode === 'weight_reps' && (
        <RmDialog ex={ex} sets={item.sets} step={step} open={showRm} onOpenChange={setShowRm}
          onApply={(weight, reps) => patchSets(sets => sets.map(s => (s.done || s.kind === 'warmup'
            ? s
            : { ...s, weight, reps, auto: false, target: undefined, failed: undefined })))} />
      )}

      {expanded && (
        <>
          {item.main && mode !== 'edit' && (
            <MainPanel
              store={store}
              itemIndex={itemIndex}
              item={item}
              ex={ex}
              config={methodConfig}
              step={step}
              weightStep={settings.weightStep}
              onReplaceSets={sets => patchSets(() => sets)}
            />
          )}

          {ex.mode === 'assist_reps' && <AssistNote bodyWeight={bodyWeightAt(date ?? dateKey(Date.now()))} sets={item.sets} />}

          {ex.lbInput && (layout === 'weight' || layout === 'assist') && (
            <p className="text-xs text-muted-foreground">lb로 적으면 kg으로 바꿔 보여 줍니다. 고칠 때는 lb로 나옵니다.</p>
          )}

          {item.progressed && !planning && doneCount === 0 && (item.progressed.held ? (
            <div role="status" className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs">
              <span className="min-w-0 flex-1">
                지난번 {ex.repRange ? `${ex.repRange.max}회` : '최대 횟수'}를 다 채웠지만 오늘 컨디션이 낮아 <b className="num">{formatWeight(item.progressed.from)}kg</b> 그대로 두었습니다.
              </span>
              <Button size="sm" variant="outline" className="h-8 shrink-0 px-3" onClick={() => {
                const p = item.progressed!
                const range = ex.repRange
                void store.update(items => items.map((it, k) => {
                  if (k !== itemIndex) return it
                  const diff = p.to - p.from
                  return {
                    ...it,
                    progressed: { from: p.from, to: p.to },
                    sets: it.sets.map(s => (s.kind === 'warmup' || s.weight === null ? s : { ...s, weight: Math.round(((s.weight ?? 0) + diff) * 100) / 100, ...(range ? { reps: range.min } : {}) })),
                  }
                }))
              }}>
                그래도 올리기
              </Button>
            </div>
          ) : (
            <div role="status" className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs">
              <span className="min-w-0 flex-1">
                지난번 {ex.repRange ? `${ex.repRange.max}회` : '최대 횟수'}를 다 채워서 <b className="num">{formatWeight(item.progressed.from)} → {formatWeight(item.progressed.to)}kg</b>으로 올렸습니다.
              </span>
              <Button size="sm" variant="outline" className="h-8 shrink-0 px-3" onClick={() => {
                const p = item.progressed!
                const diff = p.to - p.from
                void store.update(items => items.map((it, k) => {
                  if (k !== itemIndex) return it
                  const { progressed: _p, ...rest } = it
                  return { ...rest, sets: it.sets.map(s => (s.kind === 'warmup' || s.weight === null ? s : { ...s, weight: Math.round(((s.weight ?? 0) - diff) * 100) / 100 })) }
                }))
              }}>
                되돌리기
              </Button>
            </div>
          ))}

          <SetHeader layout={layout} distanceUnit={ex.distanceUnit ?? 'km'} planning={planning} />
          <SortableCards ids={item.sets.map((_, i) => String(i))} onMove={moveSet}>
          {item.sets.map((s, i) => (
            <SortableCard key={i} id={String(i)} disabled={item.sets.length < 2 || myRunning !== null}>
            {handle => (
            <div className="flex flex-col gap-2.5">
            <SetRow
              dragHandle={handle}
              index={i}
              setName={names[i]}
              layout={layout}
              set={s}
              restSec={restOf(item.sets, i, exRest, restMax)}
              running={myRunning === i && stopwatch ? stopwatch.elapsed : null}
              planning={planning}
              lbInput={Boolean(ex.lbInput)}
              onPatch={fn => {
                setHintFor(i)
                return patchSet(i, fn)
              }}
              onKind={() => setKindFor(i)}
              onToggle={() => toggle(i)}
              onStopwatch={() => toggleStopwatch(i)}
            />
            {showHint && i === hintIndex && best && (
              <div aria-label={`${names[i]} 추천 무게`} className="-mt-0.5 flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  {hintReps}회면 <b className="num text-sm">{formatWeight(hintWeight!)}kg</b>
                  <span className="text-muted-foreground"> · 최고 {formatWeight(best.weight)}×{best.reps} 기준</span>
                </span>
                <Button size="sm" variant="outline" className="h-8 shrink-0 px-3" onClick={() => void patchSet(i, () => ({ weight: hintWeight!, auto: false }))}>
                  넣기
                </Button>
              </div>
            )}
            </div>
            )}
            </SortableCard>
          ))}
          </SortableCards>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11"
              onClick={() =>
                patchSets(sets => {
                  // 지난 세트의 실패 표시·RIR은 새 세트로 가져가지 않는다. 못 채운 세트였으면 계획했던 횟수로 더한다
                  const { kind, auto: _auto, target, failed: _failed, rir: _rir, ...prev } = sets.at(-1) ?? { weight: 0, reps: 10, sec: null, km: null }
                  const last = { ...prev, reps: target ?? prev.reps }
                  // 탑세트는 하나뿐이다. 탑세트를 복사할 때는 보통 세트로 더한다
                  const copy = kind && kind !== 'top' ? { ...last, kind } : last
                  return [...sets, isCardio ? { ...copy, sec: 0, km: null, done: false } : { ...copy, done: false }]
                })
              }
            >
              세트 추가
            </Button>
            <Button variant="outline" className="h-11" disabled={item.sets.length <= 1} onClick={removeLastSet}>
              마지막 세트 삭제
            </Button>
          </div>

          {mode !== 'edit' && (
            <Button variant="outline" className="h-11" disabled={myRunning !== null} onClick={() => setRecentOpen(true)}>
              최근 세트 불러오기
            </Button>
          )}

          {ex.mode === 'weight_reps' && !item.main && mode !== 'edit' && (
            <Button variant="outline" className="h-11" onClick={() => void store.update(items => withMain(items, itemIndex, exercises))}>
              탑세트 자동 무게 쓰기 (메인 종목으로)
            </Button>
          )}

          {/* 메인 종목은 운동법이 무게를 정하므로 횟수 범위를 쓰지 않는다 */}
          {ex.mode === 'weight_reps' && !item.main && (
            <Button variant="outline" className="h-11" onClick={() => setRangeOpen(true)}>
              {ex.repRange ? `횟수 범위 ${ex.repRange.min}~${ex.repRange.max}회 · 다 채우면 +${formatWeight(step)}kg` : '횟수 범위 정하기 (자동 증량)'}
            </Button>
          )}

          {(layout === 'weight' || layout === 'assist') && (
            <div className="grid grid-cols-2 gap-2 [&>*:only-child]:col-span-2">
              {ex.mode === 'weight_reps' && (
                <Button variant="outline" className="h-11" onClick={() => setShowRm(true)}>RM 표 (1~15RM)</Button>
              )}
              <Button
                variant="outline"
                className="h-11"
                aria-pressed={Boolean(ex.lbInput)}
                onClick={() => void updateExercise(ex.id, { lbInput: !ex.lbInput })}
              >
                {ex.lbInput ? 'kg로 적기' : 'lb로 적기'}
              </Button>
            </div>
          )}

          {ex.mode === 'reps' && (
            <Button
              variant="outline"
              className="h-11"
              onClick={() => patchSets(sets => sets.map(x => ({ ...x, weight: withWeight ? null : 0 })))}
            >
              {withWeight ? '추가 중량 빼기' : '추가 중량 쓰기'}
            </Button>
          )}

          <MemoField
            key={`${itemIndex}:${ex.id}`}
            saved={item.memo ?? ''}
            onSave={memo => void store.update(items => items.map((it, i) => (i === itemIndex ? { ...it, memo } : it)))}
          />
        </>
      )}

      <Dialog open={kindFor !== null} onOpenChange={open => !open && setKindFor(null)}>
        <DialogContent>
          <DialogHeader className="text-left">
            <DialogTitle>{kindFor !== null ? `${names[kindFor] ?? `${kindFor + 1}세트`} 종류` : '세트 종류'}</DialogTitle>
            <DialogDescription>워밍업 세트는 볼륨과 기록에서 뺍니다.</DialogDescription>
          </DialogHeader>
          {kindFor !== null && item.sets.length > 1 && (
            <div role="group" aria-label="세트 순서" className="grid grid-cols-2 gap-2">
              {([-1, 1] as const).map(dir => {
                const to = kindFor + dir
                return (
                  <Button
                    key={dir}
                    variant="outline"
                    aria-label={`${names[kindFor]} ${dir < 0 ? '위로' : '아래로'}`}
                    className="h-12 text-base"
                    // 스톱워치가 도는 세트가 있으면 자리를 바꾸지 않는다 (잰 시간이 다른 줄에 적히지 않게)
                    disabled={to < 0 || to >= item.sets.length || myRunning !== null}
                    onClick={() => {
                      moveSet(kindFor, to)
                      // 창은 열어 둔 채 옮긴 세트를 따라간다 (여러 칸 옮기기 쉽게)
                      setKindFor(to)
                    }}
                  >
                    {dir < 0 ? <ChevronUp className="size-5" aria-hidden /> : <ChevronDown className="size-5" aria-hidden />}
                    {dir < 0 ? '위로' : '아래로'}
                  </Button>
                )
              })}
            </div>
          )}
          <div className="flex flex-col gap-2">
            {kindChoices.map(k => {
              const current = kindFor !== null && (item.sets[kindFor]?.kind ?? null) === k
              return (
                <Button
                  key={k ?? 'normal'}
                  variant={current ? 'default' : 'outline'}
                  aria-pressed={current}
                  className="h-12 justify-start text-base"
                  onClick={() => {
                    if (kindFor !== null) patchSets(sets => applyKind(sets, kindFor, k))
                    setKindFor(null)
                  }}
                >
                  {k ? KIND_NAMES[k] : '일반'}
                </Button>
              )
            })}
            {!planning && kindFor !== null && item.sets[kindFor]?.reps != null && (() => {
              const i = kindFor
              const s = item.sets[i]
              return (
                <Button
                  variant={s.failed ? 'destructive' : 'outline'}
                  aria-pressed={Boolean(s.failed)}
                  className="h-12 justify-start text-base"
                  onClick={() => {
                    setKindFor(null)
                    if (s.failed) {
                      // 실패를 풀면 계획했던 횟수로 돌아간다
                      void patchSet(i, x => ({ reps: x.target ?? x.reps, target: undefined, failed: undefined }))
                      return
                    }
                    void patchSet(i, x => ({ failed: true, target: x.target ?? x.reps ?? undefined }))
                    // 바로 실제 한 횟수를 적게 횟수 칸으로 간다
                    setTimeout(() => {
                      const box = document.querySelector<HTMLInputElement>(`input[aria-label="${names[i]} 횟수"]`)
                      box?.focus()
                    }, 50)
                  }}
                >
                  {s.failed ? '실패 풀기' : '실패 (계획보다 적게 함)'}
                </Button>
              )
            })()}
            {!planning && kindFor !== null && item.sets[kindFor]?.reps != null && (
              <div role="group" aria-label="남은 횟수 (RIR)" className="mt-1 flex flex-col gap-1.5">
                <span className="text-sm font-semibold">더 할 수 있었던 횟수 (RIR)</span>
                <div className="grid grid-cols-7 gap-1">
                  {[0, 1, 2, 3, 4, 5].map(n => {
                    const on = item.sets[kindFor]?.rir === n
                    return (
                      <Button key={n} variant={on ? 'default' : 'outline'} aria-pressed={on} aria-label={`RIR ${n}`} className="h-11 px-0 text-base"
                        onClick={() => {
                          void patchSet(kindFor, () => ({ rir: n }))
                          setKindFor(null)
                        }}>
                        {n === 5 ? '5+' : n}
                      </Button>
                    )
                  })}
                  <Button variant="outline" aria-label="RIR 지우기" className="h-11 px-0 text-xs" disabled={item.sets[kindFor]?.rir === undefined}
                    onClick={() => {
                      void patchSet(kindFor, () => ({ rir: undefined }))
                      setKindFor(null)
                    }}>
                    없음
                  </Button>
                </div>
                <span className="text-xs text-muted-foreground">0은 한계까지 한 것. 적어 두면 1RM 추정(RM 표·추천 무게·통계)에 반영합니다.</span>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <RangeDialog ex={ex} open={rangeOpen} onOpenChange={setRangeOpen} step={step} />

      <Dialog open={menu} onOpenChange={setMenu}>
        <DialogContent>
          <DialogHeader className="text-left">
            <DialogTitle>{ex.name}</DialogTitle>
            <DialogDescription>이 종목에 할 일을 고르세요.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => setShowInfo(true))}>자세 보기</Button>
            {formLift && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => navigate(`/form?lift=${formLift}`))}>
                자세 분석 (영상)
              </Button>
            )}
            {canBeMain && !item.main && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => void store.update(items => withMain(items, itemIndex, exercises)))}>
                메인으로 지정
              </Button>
            )}
            {item.main && (
              // 웜업처럼 메인이 아닌 종목이 메인으로 잡혔을 때 푼다. 다음에 이 종목을 골라도 메인이 되지 않는다
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => void store.update(items => withMain(items, null, exercises)))}>
                메인 해제
              </Button>
            )}
            {!isCardio && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => setRestDraft(String(exRest)))}>
                {fromRoutine ? '이 루틴의 휴식' : '이 종목 기본 휴식'} ({formatDuration(exRest)})
              </Button>
            )}
            {item.sets.some(x => x.restAuto) && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => setMaxDraft(formatDuration(restMax)))}>
                자동 휴식 최대 ({formatDuration(restMax)})
              </Button>
            )}
            {!isLast && groupEnd === itemIndex && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => void store.update(items => linkWithNext(items, itemIndex)))}>
                아래 종목과 슈퍼세트로 묶기
              </Button>
            )}
            {grouped && (
              <Button variant="outline" className="h-12 justify-start" onClick={menuAction(() => void store.update(items => unlinkGroup(items, itemIndex)))}>
                슈퍼세트 풀기 ({label?.[0]} 묶음)
              </Button>
            )}
            <Button variant="outline" className="h-12 justify-start" disabled={isFirst} onClick={menuAction(() => onMove(-1))}>위로</Button>
            <Button variant="outline" className="h-12 justify-start" disabled={isLast} onClick={menuAction(() => onMove(1))}>아래로</Button>
            <Button
              variant="outline"
              className="h-12 justify-start text-destructive"
              onClick={menuAction(() => (doneCount > 0 ? setConfirmRemove(true) : onRemove()))}
            >
              종목 삭제
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={maxDraft !== null} onOpenChange={open => !open && setMaxDraft(null)}>
        <DialogContent>
          <DialogHeader className="text-left">
            <DialogTitle>자동 휴식 최대</DialogTitle>
            <DialogDescription>{ex.name}의 탑세트·백오프 자동 휴식은 실패해도 이 시간을 넘지 않습니다. 모든 루틴에 쓰고, 직접 적은 휴식은 그대로입니다. 비우면 기본값 {formatDuration(defaultRestMax(ex))}로 돌아갑니다.</DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1 text-sm">
            최대 휴식 (분:초)
            <Input value={maxDraft ?? ''} onChange={e => setMaxDraft(e.target.value)} className="num h-11" />
          </label>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setMaxDraft(null)}>취소</Button>
            <Button
              className="h-11"
              disabled={maxDraft !== null && maxDraft.trim() !== '' && parseRest(maxDraft) === null}
              onClick={() => {
                void updateExercise(ex.id, { restMaxSec: parseRest(maxDraft ?? '') ?? undefined })
                setMaxDraft(null)
              }}
            >
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={restDraft !== null} onOpenChange={open => !open && setRestDraft(null)}>
        <DialogContent>
          <DialogHeader className="text-left">
            <DialogTitle>{ex.name} {fromRoutine ? '이 루틴의 휴식' : '기본 휴식'}</DialogTitle>
            <DialogDescription>{fromRoutine ? '모든 세트의 휴식으로 바꿉니다. 운동을 저장하면 이 루틴에만 남고, 다른 루틴과 종목 기본 휴식은 그대로입니다.' : `휴식을 따로 적지 않은 세트에 씁니다. 다음 운동에도 이어집니다.${item.sets.some(x => x.restAuto) ? ' 휴식이 자동인 탑세트·백오프·워밍업에는 쓰지 않습니다.' : ''}`}</DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1 text-sm">
            기본 휴식 (초)
            <Input inputMode="numeric" value={restDraft ?? ''} onChange={e => setRestDraft(e.target.value)} className="num h-11" />
          </label>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setRestDraft(null)}>취소</Button>
            <Button
              className="h-11"
              onClick={() => {
                const n = Math.round(Number(restDraft))
                if (Number.isFinite(n) && n > 0) {
                  const sec = Math.min(3600, Math.max(MIN_REST_SEC, n))
                  if (fromRoutine) void patchSets(sets => sets.map(x => ({ ...x, restSec: sec })))
                  else void updateExercise(ex.id, { restSec: sec })
                }
                setRestDraft(null)
              }}
            >
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ex.name}을(를) 지울까요?</DialogTitle>
            <DialogDescription>완료한 {countedSets(item.sets).filter(s => s.done).length}세트도 함께 지워집니다.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirmRemove(false)}>취소</Button>
            <Button
              variant="destructive"
              className="h-11"
              onClick={() => {
                setConfirmRemove(false)
                onRemove()
              }}
            >
              지우기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
