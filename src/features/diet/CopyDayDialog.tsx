import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

/** 복사할 날짜를 고른다. 미래 날짜로 가면 계획으로 들어간다 */
export function CopyDayDialog({ title, initial, onCopy, onClose }: { title: string; initial: string; onCopy: (date: string) => void; onClose: () => void }) {
  const [date, setDate] = useState(initial)
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date)
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>미래 날짜로 복사하면 계획으로, 오늘이나 지난 날로 복사하면 먹은 것으로 들어갑니다. 먹지 않은 계획 음식은 계획으로 남습니다.</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm">
          복사할 날짜
          <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-11" />
        </label>
        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" className="h-11 flex-1" onClick={onClose}>취소</Button>
          <Button className="h-11 flex-1" disabled={!ok} onClick={() => onCopy(date)}>복사</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
