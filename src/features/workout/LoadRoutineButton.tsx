import { useLiveQuery } from 'dexie-react-hooks'
import { ListChecks } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { allRoutines } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import type { Routine } from '@/domain/types'

/** 저장한 루틴을 부위별로 모두 보여 주고, 고르면 종목이 한 번에 들어간다. 루틴이 없으면 버튼도 없다 */
export function LoadRoutineButton({ onPick }: { onPick: (routine: Routine) => void }) {
  const settings = useSettings()
  const routines = useLiveQuery(allRoutines, [])
  const names = useExercisesMap()
  const [open, setOpen] = useState(false)
  if (!routines || routines.length === 0) return null
  return (
    <>
      <Button variant="outline" className="h-12 font-semibold" onClick={() => setOpen(true)}>
        <ListChecks className="size-4" aria-hidden />
        루틴 불러오기
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>루틴 불러오기</DialogTitle>
            <DialogDescription>고르면 종목이 지난번 무게·횟수로 한 번에 들어갑니다. 이미 있는 종목은 건너뜁니다.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {PART_IDS.filter(p => routines.some(r => r.part === p)).map(p => (
              <section key={p} aria-label={`${settings.partNames[p]} 루틴`} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">{settings.partNames[p]}</h3>
                {routines.filter(r => r.part === p).map(r => {
                  const list = r.exerciseIds.map(id => names.get(id)).filter(e => e && !e.hidden).map(e => e!.name)
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        onPick(r)
                      }}
                      className="flex min-h-14 flex-col justify-center rounded-xl bg-surface-2 px-3 py-2 text-left shadow-btn"
                    >
                      <span className="font-semibold">{r.name}</span>{' '}
                      <span className="line-clamp-2 text-xs text-muted-foreground">{list.length}종목 · {list.join(' · ')}</span>
                    </button>
                  )
                })}
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
