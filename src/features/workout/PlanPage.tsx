import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { addPlanItem, addRoutineToPlan, deletePlan, exercisesInSessionsOn, getPlan, moveItemIn, moveItemTo } from '@/db/repo'
import { parseDateKey } from '@/domain/date'
import type { PartId, Routine } from '@/domain/types'
import { ExerciseCard } from './ExerciseCard'
import { ExerciseSheet } from './ExerciseSheet'
import { LoadRoutineButton } from './LoadRoutineButton'
import { movedIndex, SortableCard, SortableCards } from './SortableCards'
import { SaveRoutineDialog } from './SaveRoutineDialog'
import { planStore } from './itemsStore'
import { PartPicker } from './PartPicker'

const WEEKDAYS = '일월화수목금토'
export const planTitle = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]}) 운동 계획`
}

/** 그 날 운동 계획을 세우고 고치는 화면. 카드는 운동 기록과 같고 완료·휴식만 없다 */
export function PlanPage({ date, extra }: { date: string; extra?: (items: number) => React.ReactNode }) {
  const navigate = useNavigate()
  const plan = useLiveQuery(async () => (await getPlan(date)) ?? null, [date])
  // 그날 운동에 이미 들어간 종목은 "불러옴"으로 표시한다
  const loaded = useLiveQuery(() => exercisesInSessionsOn(date), [date])
  const [picking, setPicking] = useState<boolean | null>(null)
  const [part, setPart] = useState<PartId | null>(null)
  const [expanded, setExpanded] = useState<number | null>(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [savingRoutine, setSavingRoutine] = useState(false)

  if (plan === undefined) return null
  const items = plan?.items ?? []
  const showPicker = picking ?? items.length === 0
  const store = planStore(date, items)

  const pick = async (exerciseId: string) => {
    const next = await addPlanItem(date, exerciseId)
    setPart(null)
    setExpanded(next.items.length - 1)
    setPicking(false)
  }

  const pickRoutine = async (routine: Routine) => {
    const before = items.length
    const next = await addRoutineToPlan(date, routine)
    setPart(null)
    setExpanded(next && next.items.length > before ? before : null)
    setPicking(false)
  }

  if (showPicker) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{planTitle(date)}</h1>
        <p className="text-sm text-muted-foreground">계획에 넣을 부위를 고르세요.</p>
        <LoadRoutineButton onPick={r => void pickRoutine(r)} />
        <PartPicker onPick={setPart} />
        {items.length > 0 && <Button variant="outline" className="h-12" onClick={() => setPicking(false)}>돌아가기</Button>}
        {part && <ExerciseSheet part={part} open onOpenChange={open => !open && setPart(null)} onPick={id => void pick(id)} onPickRoutine={r => void pickRoutine(r)} />}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{planTitle(date)}</h1>
        <Button aria-label="종목 추가" className="h-11 shrink-0 font-semibold" onClick={() => setPicking(true)}>
          <Plus className="size-4" aria-hidden />
          종목
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">그날 운동 탭에서 한 번에 불러와 그대로 하거나 고쳐서 할 수 있습니다.</p>
      {extra?.(items.length)}
      <SortableCards
        ids={items.map((it, i) => `${i}:${it.exerciseId}`)}
        onMove={(from, to) => {
          void moveItemTo(store, from, to)
          setExpanded(e => (e === null ? null : movedIndex(e, from, to)))
        }}
      >
      {items.map((it, i) => (
        <SortableCard key={`${date}-${i}-${it.exerciseId}`} id={`${i}:${it.exerciseId}`}>
        {handle => (
        <ExerciseCard
          dragHandle={handle}
          store={store}
          date={date}
          itemIndex={i}
          mode="plan"
          expanded={expanded === i}
          onExpand={o => setExpanded(o ? i : null)}
          onMove={dir => {
            void moveItemIn(store, i, dir)
            setExpanded(e => (e === i ? i + dir : e === i + dir ? i : e))
          }}
          onRemove={() => {
            void store.update(list => list.filter((_, k) => k !== i))
            setExpanded(e => (e === null || e < i ? e : e === i ? null : e - 1))
          }}
          isFirst={i === 0}
          isLast={i === items.length - 1}
          badge={loaded?.has(it.exerciseId) ? '불러옴' : undefined}
        />
        )}
        </SortableCard>
      ))}
      </SortableCards>
      <Button variant="outline" className="h-11" onClick={() => setSavingRoutine(true)}>루틴으로 저장</Button>
      <SaveRoutineDialog items={items} open={savingRoutine} onOpenChange={setSavingRoutine} />
      <Button variant="outline" className="h-12 text-destructive" onClick={() => setConfirmDelete(true)}>계획 지우기</Button>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>이 날 운동 계획을 지울까요?</DialogTitle>
            <DialogDescription>이미 불러와서 한 운동 기록은 그대로 남습니다.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirmDelete(false)}>취소</Button>
            <Button
              variant="destructive"
              className="h-11"
              onClick={async () => {
                setConfirmDelete(false)
                await deletePlan(date)
                navigate('/')
              }}
            >
              지우기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
