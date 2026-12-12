import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { updateExercise } from '@/db/repo'
import { validRange } from '@/domain/progression'
import { formatWeight } from '@/domain/session'
import type { Exercise } from '@/domain/types'

/** 종목의 횟수 범위를 정한다. 모든 세트가 최대 횟수를 채운 다음 운동에서 무게를 한 단계 올린다 */
export function RangeDialog({ ex, open, onOpenChange, step }: { ex: Exercise; open: boolean; onOpenChange: (o: boolean) => void; step: number }) {
  const [minText, setMinText] = useState<string | null>(null)
  const [maxText, setMaxText] = useState<string | null>(null)
  const min = Number(minText ?? ex.repRange?.min ?? 8)
  const max = Number(maxText ?? ex.repRange?.max ?? 12)
  const ok = validRange(min, max)
  const close = () => {
    setMinText(null)
    setMaxText(null)
    onOpenChange(false)
  }
  const save = async (range: { min: number; max: number } | undefined) => {
    await updateExercise(ex.id, { repRange: range })
    close()
  }
  return (
    <Dialog open={open} onOpenChange={o => (o ? onOpenChange(true) : close())}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>{ex.name} 횟수 범위</DialogTitle>
          <DialogDescription>
            같은 무게로 횟수를 늘려 가다가, 모든 세트가 최대 횟수를 채우면 다음 운동에서 무게를 {formatWeight(step)}kg 올리고 최소 횟수부터 다시 시작합니다.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 text-sm">
          <Input aria-label="최소 횟수" inputMode="numeric" className="h-11 w-16 text-center" value={minText ?? String(ex.repRange?.min ?? 8)} onChange={e => setMinText(e.target.value)} />
          <span>~</span>
          <Input aria-label="최대 횟수" inputMode="numeric" className="h-11 w-16 text-center" value={maxText ?? String(ex.repRange?.max ?? 12)} onChange={e => setMaxText(e.target.value)} />
          <span>회</span>
        </div>
        {!ok && <p className="text-xs text-destructive">1~30회 사이에서 최소가 최대보다 작게 적어 주세요.</p>}
        <p className="text-xs text-muted-foreground">실패 세트가 있거나 한 세트라도 최대 횟수에 못 미치면 무게를 그대로 둡니다. 메인 종목은 운동법이 무게를 정하므로 적용하지 않습니다.</p>
        <DialogFooter className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" disabled={!ex.repRange} onClick={() => void save(undefined)}>범위 끄기</Button>
          <Button className="h-11" disabled={!ok} onClick={() => void save({ min, max })}>저장</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
