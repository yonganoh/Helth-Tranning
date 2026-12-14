import { useLiveQuery } from 'dexie-react-hooks'
import { ListChecks, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { allRoutines, deleteRoutine } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import { countedSets } from '@/domain/session'
import type { Routine } from '@/domain/types'

/** 저장한 루틴을 부위별로 모두 보여 주고, 고르면 종목이 한 번에 들어간다. 루틴이 없으면 버튼도 없다 */
export function LoadRoutineButton({ onPick }: { onPick: (routine: Routine) => void }) {
  const settings = useSettings()
  const routines = useLiveQuery(allRoutines, [])
  const names = useExercisesMap()
  const [open, setOpen] = useState(false)
  // 지우기는 한 번 더 누르게 한다
  const [asking, setAsking] = useState<{ id: string; at: number } | null>(null)
  const close = () => {
    setOpen(false)
    setAsking(null)
  }
  // 마지막 루틴을 지우면 창을 닫는다 (나중에 루틴이 생겨도 저절로 열리지 않게)
  if (open && routines && routines.length === 0) close()
  if (!routines || routines.length === 0) return null
  return (
    <>
      <Button
        variant="outline"
        className="h-12 font-semibold"
        onClick={() => {
          setAsking(null)
          setOpen(true)
        }}
      >
        <ListChecks className="size-4" aria-hidden />
        루틴 불러오기
      </Button>
      <Dialog open={open} onOpenChange={o => (o ? setOpen(true) : close())}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>루틴 불러오기</DialogTitle>
            <DialogDescription>
              고르면 저장한 세트(무게·횟수)로 한 번에 들어갑니다. 「지난 기록」 표시 종목은 세트가 저장되지 않아 지난번 운동대로 들어갑니다. 이미 있는 종목은 건너뜁니다.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {PART_IDS.filter(p => routines.some(r => r.part === p)).map(p => (
              <section key={p} aria-label={`${settings.partNames[p]} 루틴`} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">{settings.partNames[p]}</h3>
                {routines.filter(r => r.part === p).map(r => {
                  // 세트를 저장해 둔 종목은 세트 수를, 아니면(세트 저장 기능 전에 만든 루틴) 지난 기록으로 들어간다고 보여 준다
                  const list = r.exerciseIds.flatMap(id => {
                    const e = names.get(id)
                    if (!e || e.hidden) return []
                    const saved = r.sets?.[id]
                    return [saved?.length ? `${e.name} ${countedSets(saved).length}세트` : `${e.name} (지난 기록)`]
                  })
                  return (
                    <div key={r.id} className="flex items-stretch gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          close()
                          onPick(r)
                        }}
                        className="flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-xl bg-surface-2 px-3 py-2 text-left shadow-btn"
                      >
                        <span className="font-semibold">{r.name}</span>{' '}
                        <span className="line-clamp-3 text-xs text-muted-foreground">{list.length}종목 · {list.join(' · ')}</span>
                      </button>
                      {asking?.id === r.id ? (
                        <button
                          type="button"
                          aria-label={`${r.name} 정말 지우기`}
                          className="shrink-0 rounded-xl bg-destructive px-3 text-sm font-semibold text-white"
                          onClick={() => {
                            // 휴지통을 두 번 빨리 누른 것은 지우지 않는다
                            if (Date.now() - asking.at < 400) return
                            setAsking(null)
                            void deleteRoutine(r.id)
                          }}
                        >
                          정말 지우기
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`${r.name} 지우기`}
                          className="grid w-11 shrink-0 place-items-center rounded-xl text-destructive"
                          onClick={() => setAsking({ id: r.id, at: Date.now() })}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      )}
                    </div>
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
