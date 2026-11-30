import { Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { updateExercise, updateSession } from '@/db/repo'
import { effectiveRest, MIN_REST_SEC } from '@/domain/rest'
import { clampReps, clampWeight, stepWeight } from '@/domain/session'
import type { Session, SetEntry } from '@/domain/types'
import { keepAwake, playBeep, primeAudio, vibrate } from '@/lib/alarm'
import { RestBar } from './RestBar'
import { SetRow } from './SetRow'
import { useRestTimer } from './useRestTimer'

interface Props {
  session: Session
  itemIndex: number
  /** 끝난 운동을 고치는 중이면 휴식 타이머를 띄우지 않는다 */
  editing: boolean
  onNext: () => void
  onFinish: () => void
}

export function LogView({ session, itemIndex, editing, onNext, onFinish }: Props) {
  const settings = useSettings()
  const exercises = useExercisesMap()
  const item = session.items[itemIndex]
  const ex = item ? exercises.get(item.exerciseId) : undefined
  const [memo, setMemo] = useState(item?.memo ?? '')

  const rest = useRestTimer(() => {
    if (settings.sound) playBeep()
    if (settings.vibrate) vibrate()
  })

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
    if (done) rest.start(restSec)
    else rest.stop()
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-2xl border p-4">
        <div>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" style={{ background: settings.partColors[ex.part] }}>
            {settings.partNames[ex.part]}
          </span>
        </div>
        <h2 className="text-lg font-bold">{ex.name}</h2>

        {item.sets.map((s, i) => (
          <SetRow
            key={i}
            index={i}
            weight={ex.mode === 'weight_reps' ? (s.weight ?? 0) : null}
            reps={s.reps ?? 1}
            done={s.done}
            onWeightStep={dir => patchSet(i, cur => ({ weight: stepWeight(cur.weight ?? 0, dir, settings.weightStep) }))}
            onWeightCommit={raw => patchSet(i, () => ({ weight: clampWeight(raw) }))}
            onRepsStep={dir => patchSet(i, cur => ({ reps: clampReps((cur.reps ?? 1) + dir) }))}
            onRepsCommit={raw => patchSet(i, () => ({ reps: clampReps(raw) }))}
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
              className="grid size-10 place-items-center rounded-lg bg-muted"
              onClick={() => void updateExercise(ex.id, { restSec: Math.max(MIN_REST_SEC, restSec - 10) })}
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <b className="num w-12 text-center">{restSec}초</b>
            <button
              type="button"
              aria-label="쉬는 시간 늘리기"
              className="grid size-10 place-items-center rounded-lg bg-muted"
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

      {!editing && rest.endAt !== null && <RestBar remaining={rest.remaining} done={rest.done} onAdd={rest.add} onStop={rest.stop} />}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12 font-semibold" onClick={onNext}>다음 종목</Button>
        <Button variant="outline" className="h-12 font-semibold" onClick={onFinish}>운동 끝내기</Button>
      </div>
    </div>
  )
}
