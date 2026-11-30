import { Info, Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { setMainItem, updateExercise, updateSession } from '@/db/repo'
import { backoffWeight, DEFAULT_METHOD_CONFIG, KIND_NAMES } from '@/domain/method'
import { effectiveRest, MIN_REST_SEC } from '@/domain/rest'
import type { Session, SetEntry } from '@/domain/types'
import { keepAwake, primeAudio } from '@/lib/alarm'
import { ExerciseInfo } from './ExerciseInfo'
import { MainPanel } from './MainPanel'
import { KIND_MARK, layoutFor, SetHeader, SetRow } from './SetRow'
import { useStopwatch } from './useStopwatch'

interface Props {
  session: Session
  itemIndex: number
  /** 끝난 운동을 고치는 중이면 휴식 타이머를 띄우지 않는다 */
  editing: boolean
  onRestStart: (sec: number) => void
  onRestStop: () => void
  onNext: () => void
  onFinish: () => void
}

export function LogView({ session, itemIndex, editing, onRestStart, onRestStop, onNext, onFinish }: Props) {
  const settings = useSettings()
  const exercises = useExercisesMap()
  const item = session.items[itemIndex]
  const ex = item ? exercises.get(item.exerciseId) : undefined
  const [memo, setMemo] = useState(item?.memo ?? '')
  const [showInfo, setShowInfo] = useState(false)
  const stopwatch = useStopwatch(`stopwatch:${editing ? 'edit' : 'live'}:${session.id}:${itemIndex}`)

  useEffect(() => {
    void keepAwake(true)
    return () => void keepAwake(false)
  }, [])

  if (!item || !ex) return null

  const restSec = effectiveRest(ex, settings)
  const methodConfig = { ...DEFAULT_METHOD_CONFIG, ...ex.methodConfig }
  const step = methodConfig.step ?? settings.weightStep
  const canBeMain = ex.mode === 'weight_reps' || ex.mode === 'reps'
  const kinds = [...new Set(item.sets.flatMap(s => s.kind ?? []))]

  // 화면에 보이는 값이 아니라 저장된 최신 값에서 고친다 (연달아 눌러도 누락이 없다)
  const patchSets = (fn: (sets: SetEntry[]) => SetEntry[]) =>
    void updateSession(session.id, latest => ({
      ...latest,
      items: latest.items.map((it, i) => (i === itemIndex ? { ...it, sets: fn(it.sets.map(s => ({ ...s }))) } : it)),
    }))
  const patchSet = (i: number, fn: (set: SetEntry) => Partial<SetEntry>) =>
    patchSets(sets => sets.map((s, k) => (k === i ? { ...s, ...fn(s) } : s)))

  const isCardio = ex.mode === 'time_distance'
  const withWeight = item.sets.some(s => s.weight !== null)
  const layout = layoutFor(ex.mode, withWeight)

  /** 돌고 있는 스톱워치를 멈추고 잰 시간을 그 줄에 완료로 적는다. 멈춘 줄 번호를 돌려준다 */
  const commitStopwatch = (): number | null => {
    const stopped = stopwatch.stop()
    if (!stopped) return null
    patchSet(stopped.index, () => ({ sec: stopped.sec, done: true }))
    return stopped.index
  }

  const toggle = (i: number) => {
    primeAudio()
    // 재는 중인 줄의 완료를 누르면 잰 시간을 적고 끝낸다
    if (stopwatch.index === i) {
      commitStopwatch()
      if (!editing && !isCardio) onRestStart(restSec)
      return
    }
    const done = !item.sets[i].done
    patchSets(sets => {
      const next = sets.map((x, k) => (k === i ? { ...x, done } : x))
      // 탑세트를 마치면 실제로 한 횟수에 맞춰 남은 백오프 무게를 다시 계산한다
      const top = next[i]
      if (!done || top.kind !== 'top') return next
      const back = backoffWeight(top.weight ?? 0, top.reps ?? 0, methodConfig, step)
      return next.map(x => (x.kind === 'backoff' && !x.done ? { ...x, weight: back } : x))
    })
    if (editing || isCardio) return
    if (!done) return onRestStop()
    // 드랍세트는 쉬지 않고 바로 이어 하고, 레스트-포즈는 20초만 쉰다
    const nextKind = item.sets[i + 1]?.kind
    if (nextKind === 'drop') return
    onRestStart(nextKind === 'rest_pause' ? 20 : restSec)
  }

  // 재던 줄을 멈춰 시간을 적고 완료로 표시한다. 다른 줄을 눌렀으면 그 줄을 새로 잰다
  const toggleStopwatch = (i: number) => {
    const stopped = commitStopwatch()
    if (stopped !== null && !editing && !isCardio) onRestStart(restSec)
    if (stopped !== i) {
      primeAudio()
      stopwatch.start(i)
    }
  }

  // 화면을 떠나기 전에 재던 시간을 적어 둔다. 적지 않으면 끝낼 때 그 줄이 빠진다
  const leave = (then: () => void) => {
    commitStopwatch()
    then()
  }

  const removeLastSet = () => {
    if (stopwatch.index === item.sets.length - 1) stopwatch.discard()
    patchSets(sets => sets.slice(0, -1))
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-2xl border p-3">
        <div>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" style={{ background: settings.partColors[ex.part] }}>
            {settings.partNames[ex.part]}
          </span>
          {item.main && <span className="ml-1.5 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">메인</span>}
        </div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{ex.name}</h2>
          <button
            type="button"
            aria-label={`${ex.name} 자세 보기`}
            onClick={() => setShowInfo(true)}
            className="flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-primary"
          >
            <Info className="size-4" aria-hidden />
            자세
          </button>
        </div>
        <ExerciseInfo exerciseId={showInfo ? ex.id : null} onClose={() => setShowInfo(false)} />

        {item.main && !editing && (
          <MainPanel
            sessionId={session.id}
            itemIndex={itemIndex}
            item={item}
            ex={ex}
            config={methodConfig}
            step={step}
            onReplaceSets={sets => patchSets(() => sets)}
          />
        )}
        {!item.main && canBeMain && !editing && (
          <Button variant="outline" className="h-11" onClick={() => void setMainItem(session.id, itemIndex)}>메인으로 지정</Button>
        )}

        <SetHeader layout={layout} distanceUnit={ex.distanceUnit ?? 'km'} />
        {kinds.length > 0 && (
          <p className="text-[11px] text-muted-foreground">{kinds.map(k => `${KIND_MARK[k]} = ${KIND_NAMES[k]}`).join(' · ')}</p>
        )}
        {item.sets.map((s, i) => (
          <SetRow
            key={i}
            index={i}
            layout={layout}
            set={s}
            weightStep={settings.weightStep}
            running={stopwatch.index === i ? stopwatch.elapsed : null}
            onPatch={fn => patchSet(i, fn)}
            onToggle={() => toggle(i)}
            onStopwatch={() => toggleStopwatch(i)}
          />
        ))}

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="h-11"
            onClick={() =>
              patchSets(sets => {
                const last = sets.at(-1) ?? { weight: 0, reps: 10, sec: null, km: null }
                return [...sets, isCardio ? { ...last, sec: 0, km: null, done: false } : { ...last, done: false }]
              })
            }
          >
            세트 추가
          </Button>
          <Button variant="outline" className="h-11" disabled={item.sets.length <= 1} onClick={removeLastSet}>
            마지막 세트 삭제
          </Button>
        </div>

        {ex.mode === 'reps' && (
          <Button
            variant="outline"
            className="h-11"
            onClick={() => patchSets(sets => sets.map(x => ({ ...x, weight: withWeight ? null : 0 })))}
          >
            {withWeight ? '추가 중량 빼기' : '추가 중량 쓰기'}
          </Button>
        )}

        {!isCardio && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span>이 종목 쉬는 시간</span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                aria-label="쉬는 시간 줄이기"
                className="grid size-11 place-items-center rounded-lg bg-muted"
                onClick={() => void updateExercise(ex.id, { restSec: Math.max(MIN_REST_SEC, restSec - 10) })}
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <b className="num w-12 text-center">{restSec}초</b>
              <button
                type="button"
                aria-label="쉬는 시간 늘리기"
                className="grid size-11 place-items-center rounded-lg bg-muted"
                onClick={() => void updateExercise(ex.id, { restSec: restSec + 10 })}
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </span>
          </div>
        )}

        <Input
          aria-label="종목 메모"
          placeholder="메모 (선택)"
          value={memo}
          onChange={e => setMemo(e.target.value)}
          onBlur={() => {
            if (memo === item.memo) return
            void updateSession(session.id, latest => ({
              ...latest,
              items: latest.items.map((it, i) => (i === itemIndex ? { ...it, memo } : it)),
            }))
          }}
          className="h-11"
        />
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12 font-semibold" onClick={() => leave(onNext)}>다음 종목</Button>
        <Button variant="outline" className="h-12 font-semibold" onClick={() => leave(onFinish)}>운동 끝내기</Button>
      </div>
    </div>
  )
}
