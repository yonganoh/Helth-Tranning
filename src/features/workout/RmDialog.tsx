import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { recentSetsFor } from '@/db/repo'
import { parseDateKey } from '@/domain/date'
import { bestOf, estimate1RM, rmTable } from '@/domain/rm'
import { formatWeight } from '@/domain/session'
import type { Exercise, SetEntry } from '@/domain/types'
import { cn } from '@/lib/utils'

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/**
 * 1RM~15RM 표. 기준은 최근 10번 운동과 오늘 끝낸 세트 중 가장 센 세트이고, 무게·횟수를 직접 바꿔 볼 수도 있다.
 * 줄을 누르면 아직 안 한 세트(워밍업 제외)에 그 무게·횟수를 넣는다
 */
export function RmDialog({ ex, sets, step, open, onOpenChange, onApply }: {
  ex: Exercise; sets: SetEntry[]; step: number; open: boolean; onOpenChange: (open: boolean) => void
  onApply: (weight: number, reps: number) => void
}) {
  const history = useLiveQuery(() => (open ? recentSetsFor(ex.id, 10) : Promise.resolve([])), [ex.id, open])
  const best = bestOf([...(history ?? []), ...sets.map(set => ({ set, date: null }))])
  const [weightText, setWeightText] = useState<string | null>(null)
  const [repsText, setRepsText] = useState<string | null>(null)
  const weight = Number((weightText ?? String(best?.weight ?? '')).replace(',', '.'))
  const reps = Math.round(Number(repsText ?? String(best?.reps ?? '')))
  const valid = weight > 0 && reps >= 1 && reps <= 15
  const oneRM = valid ? estimate1RM(weight, reps) : 0
  const rows = valid ? rmTable(oneRM, step) : []
  const remaining = sets.filter(s => !s.done && s.kind !== 'warmup').length

  const close = (o: boolean) => {
    if (!o) {
      setWeightText(null)
      setRepsText(null)
    }
    onOpenChange(o)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>{ex.name} RM 표</DialogTitle>
          <DialogDescription>
            {best
              ? `기준: ${best.date ? dayText(best.date) : '오늘'} ${formatWeight(best.weight)}kg × ${best.reps}회 (최근 기록 중 가장 센 세트)`
              : '아직 기록이 없습니다. 아는 무게와 횟수를 넣어 보세요.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 text-sm">
          <Input aria-label="기준 무게" inputMode="decimal" className="h-11 w-20 text-center" value={weightText ?? String(best?.weight ?? '')}
            onChange={e => setWeightText(e.target.value)} />
          <span className="whitespace-nowrap">kg ×</span>
          <Input aria-label="기준 횟수" inputMode="numeric" className="h-11 w-16 text-center" value={repsText ?? String(best?.reps ?? '')}
            onChange={e => setRepsText(e.target.value)} />
          <span>회</span>
          {valid && <span className="ml-auto text-right"><span className="text-xs text-muted-foreground">1RM 약</span> <b className="num">{formatWeight(Math.round(oneRM * 10) / 10)}kg</b></span>}
        </div>
        {!valid && (weightText !== null || repsText !== null) && <p className="text-xs text-destructive">무게와 1~15회 사이 횟수를 넣어 주세요.</p>}

        {rows.length > 0 && (
          <table className="w-full text-center text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr><th className="py-1.5 font-medium">RM</th><th className="font-medium">무게 ({step}kg 단위)</th><th className="font-medium">계산값</th><th className="font-medium">%</th><th /></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.reps} className={cn('num border-t', r.reps === reps && 'bg-primary/10 font-semibold')}>
                  <td className="py-1.5 font-semibold">{r.reps}RM</td>
                  <td className="font-bold">{formatWeight(r.plate)}kg</td>
                  <td className="text-xs text-muted-foreground">{formatWeight(Math.round(r.exact * 10) / 10)}</td>
                  <td className="text-xs text-muted-foreground">{r.pct}%</td>
                  <td className="py-1">
                    <Button size="sm" variant="outline" className="h-9 px-2.5" aria-label={`${r.reps}RM ${formatWeight(r.plate)}kg 남은 세트에 넣기`}
                      disabled={remaining === 0} onClick={() => {
                        onApply(r.plate, r.reps)
                        close(false)
                      }}>
                      넣기
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-xs text-muted-foreground">
          「넣기」는 아직 안 한 세트 {remaining}개(워밍업 제외)의 무게·횟수를 바꿉니다. 무게는 안전하게 원판 단위로 내려 적었습니다. 추정값이라 컨디션에 따라 ±1~2회 차이가 날 수 있습니다.
        </p>
      </DialogContent>
    </Dialog>
  )
}
