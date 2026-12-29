import { useLiveQuery } from 'dexie-react-hooks'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { recentSetListsFor } from '@/db/repo'
import { parseDateKey } from '@/domain/date'
import { formatDuration, formatWeight, setNames } from '@/domain/session'
import type { Exercise, SetEntry } from '@/domain/types'

function setText(s: SetEntry, ex: Exercise): string {
  const out: string[] = []
  if (s.weight !== null) out.push(`${formatWeight(s.weight)}kg`)
  if (s.reps !== null) out.push(`${s.reps}회`)
  if (s.sec !== null) out.push(formatDuration(s.sec))
  if (s.km !== null) out.push(`${s.km}${ex.distanceUnit ?? 'km'}`)
  return out.join(' × ')
}

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`
}

/** 그 종목을 최근에 한 운동 목록. 하나를 고르면 그날 세트를 지금 세트로 깐다 */
export function RecentSetsDialog({ ex, doneCount, open, onOpenChange, onPick }: {
  ex: Exercise
  /** 지금 이미 완료한 세트 수. 이 세트들은 그대로 두고 나머지만 바꾼다 */
  doneCount: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (sets: SetEntry[]) => void
}) {
  const rows = useLiveQuery(() => (open ? recentSetListsFor(ex.id, 5) : Promise.resolve(undefined)), [open, ex.id])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>최근 세트 불러오기</DialogTitle>
          <DialogDescription>
            {doneCount > 0 ? `완료한 ${doneCount}세트는 그대로 두고, 남은 세트를 고른 날의 것으로 바꿉니다.` : '고른 날의 무게·횟수·쉬는 시간으로 지금 세트를 바꿉니다.'}
          </DialogDescription>
        </DialogHeader>
        {rows?.length === 0 && <p role="status" className="py-4 text-center text-sm text-muted-foreground">아직 끝낸 기록이 없습니다.</p>}
        <div className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto">
          {rows?.map((r, i) => {
            const names = setNames(r.sets)
            return (
              <button
                key={i}
                type="button"
                disabled={r.sets.length <= doneCount}
                onClick={() => {
                  onPick(r.sets)
                  onOpenChange(false)
                }}
                className="flex flex-col gap-1 rounded-xl border p-3 text-left active:bg-accent disabled:opacity-50"
              >
                <span className="text-sm font-bold">{dayText(r.date)}</span>
                <span className="num flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                  {r.sets.map((s, k) => <span key={k}>{names[k]} {setText(s, ex)}</span>)}
                </span>
                {r.sets.length <= doneCount && <span className="text-xs">이미 이만큼 완료했습니다.</span>}
              </button>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
