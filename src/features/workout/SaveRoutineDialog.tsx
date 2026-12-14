import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { addRoutine, allRoutines, nextRoutineName, overwriteRoutine } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import { routineMemosOf, routineSetsOf } from '@/domain/session'
import { supersetGroupsOf } from '@/domain/superset'
import type { PartId, SessionItem } from '@/domain/types'

/** 지금 목록의 종목과 세트(무게·횟수)를 루틴으로 저장한다. 부위는 가장 많은 종목의 부위, 이름은 "가슴 루틴 n"이 기본 */
export function SaveRoutineDialog({ items, open, onOpenChange }: { items: SessionItem[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const exerciseIds = items.map(it => it.exerciseId)
  const settings = useSettings()
  const exercises = useExercisesMap()
  const counts = new Map<PartId, number>()
  for (const id of exerciseIds) {
    const p = exercises.get(id)?.part
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'chest'
  const [chosen, setChosen] = useState<PartId | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const part = chosen ?? common
  const suggested = useLiveQuery(() => nextRoutineName(part, settings.partNames[part]), [part, settings.partNames[part]])
  const name = typed ?? suggested ?? ''

  const routines = useLiveQuery(allRoutines, [])
  // 덮어쓰기는 한 번 더 누르게 한다. 두 번 빨리 누른 것은 무시한다
  const [asking, setAsking] = useState<{ id: string; at: number } | null>(null)

  const close = () => {
    setChosen(null)
    setTyped(null)
    setAsking(null)
    onOpenChange(false)
  }
  const overwrite = async (id: string) => {
    if (!asking || asking.id !== id || Date.now() - asking.at < 400) return
    await overwriteRoutine(id, exerciseIds, routineSetsOf(items), routineMemosOf(items), supersetGroupsOf(items))
    close()
  }
  const save = async () => {
    await addRoutine({ part, name, exerciseIds, sets: routineSetsOf(items), memos: routineMemosOf(items), supersets: supersetGroupsOf(items) })
    close()
  }

  return (
    <Dialog open={open} onOpenChange={o => (o ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>루틴으로 저장</DialogTitle>
          <DialogDescription>
            종목 {new Set(exerciseIds).size}개와 세트의 무게·횟수, 메모를 저장합니다. 다음에 부위를 고르면 맨 위에 나옵니다.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <select
            aria-label="루틴 부위"
            value={part}
            onChange={e => setChosen(e.target.value as PartId)}
            className="h-11 rounded-xl border bg-transparent px-3 text-base"
          >
            {PART_IDS.map(p => <option key={p} value={p}>{settings.partNames[p]}</option>)}
          </select>
          <Input aria-label="루틴 이름" value={name} onChange={e => setTyped(e.target.value)} className="h-11 text-base" />
        </div>
        {routines && routines.length > 0 && exerciseIds.length > 0 && (
          <section aria-label="기존 루틴에 덮어쓰기" className="flex flex-col gap-2 border-t pt-3">
            <h3 className="text-xs font-semibold text-muted-foreground">또는 기존 루틴에 덮어쓰기 (이름은 그대로, 종목·세트·메모를 지금 것으로)</h3>
            <div className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              {routines.map(r => {
                const armed = asking?.id === r.id
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-label={armed ? `${r.name}에 정말 덮어쓰기` : `${r.name}에 덮어쓰기`}
                    onClick={() => (armed ? void overwrite(r.id) : setAsking({ id: r.id, at: Date.now() }))}
                    className={
                      armed
                        ? 'flex min-h-12 items-center justify-between gap-2 rounded-xl bg-destructive px-3 text-left text-sm font-semibold text-white'
                        : 'flex min-h-12 items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 text-left text-sm shadow-btn'
                    }
                  >
                    <span className="min-w-0 truncate">{settings.partNames[r.part]} · {r.name}</span>
                    <span className="shrink-0 text-xs">{armed ? '정말 덮어쓰기' : `${r.exerciseIds.length}종목`}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={close}>취소</Button>
          <Button className="h-11" disabled={!name.trim() || exerciseIds.length === 0} onClick={() => void save()}>저장</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
