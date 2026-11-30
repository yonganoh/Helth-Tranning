import { Info, Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { updateExercise, updateSession } from '@/db/repo'
import { effectiveRest, MIN_REST_SEC } from '@/domain/rest'
import { clampReps, stepWeight } from '@/domain/session'
import type { Session, SetEntry } from '@/domain/types'
import { keepAwake, primeAudio } from '@/lib/alarm'
import { ExerciseInfo } from './ExerciseInfo'
import { SetHeader, SetRow } from './SetRow'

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

  useEffect(() => {
    void keepAwake(true)
    return () => void keepAwake(false)
  }, [])

  if (!item || !ex) return null

  const restSec = effectiveRest(ex, settings)

  // 화면에 보이는 값이 아니라 저장된 최신 값에서 고친다 (연달아 눌러도 누락이 없다)
  const patchSets = (fn: (sets: SetEntry[]) => SetEntry[]) =>
    void updateSession(session.id, latest => ({
      ...latest,
      items: latest.items.map((it, i) => (i === itemIndex ? { ...it, sets: fn(it.sets.map(s => ({ ...s }))) } : it)),
    }))
  const patchSet = (i: number, fn: (set: SetEntry) => Partial<SetEntry>) =>
    patchSets(sets => sets.map((s, k) => (k === i ? { ...s, ...fn(s) } : s)))

  const toggle = (i: number) => {
    primeAudio()
    const done = !item.sets[i].done
    patchSet(i, () => ({ done }))
    if (editing) return
    if (done) onRestStart(restSec)
    else onRestStop()
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-2xl border p-3">
        <div>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" style={{ background: settings.partColors[ex.part] }}>
            {settings.partNames[ex.part]}
          </span>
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

        <SetHeader withWeight={ex.mode === 'weight_reps'} />
        {item.sets.map((s, i) => (
          <SetRow
            key={i}
            index={i}
            weight={ex.mode === 'weight_reps' ? (s.weight ?? 0) : null}
            reps={s.reps ?? 1}
            done={s.done}
            onWeightStep={dir => patchSet(i, cur => ({ weight: stepWeight(cur.weight ?? 0, dir, settings.weightStep) }))}
            onWeightCommit={weight => patchSet(i, () => ({ weight }))}
            onRepsStep={dir => patchSet(i, cur => ({ reps: clampReps((cur.reps ?? 1) + dir) }))}
            onRepsCommit={reps => patchSet(i, () => ({ reps }))}
            onToggle={() => toggle(i)}
          />
        ))}

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => patchSets(sets => [...sets, { ...(sets.at(-1) ?? { weight: 0, reps: 10, sec: null, km: null }), done: false }])}
          >
            세트 추가
          </Button>
          <Button variant="outline" className="h-11" disabled={item.sets.length <= 1} onClick={() => patchSets(sets => sets.slice(0, -1))}>
            마지막 세트 삭제
          </Button>
        </div>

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
        <Button variant="outline" className="h-12 font-semibold" onClick={onNext}>다음 종목</Button>
        <Button variant="outline" className="h-12 font-semibold" onClick={onFinish}>운동 끝내기</Button>
      </div>
    </div>
  )
}
