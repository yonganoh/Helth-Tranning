import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { copySessionToPlan, getPlan } from '@/db/repo'
import { addDays } from '@/domain/date'
import type { Session } from '@/domain/types'

/** 지난 운동을 다른 날 계획으로 복사한다. 그 날에 계획이 있으면 바꿀지 뒤에 더할지 묻는다 */
export function CopyToPlanDialog({ session, todayKey, onClose }: { session: Session; todayKey: string; onClose: () => void }) {
  const navigate = useNavigate()
  const [date, setDate] = useState(addDays(todayKey, 1))
  const [asking, setAsking] = useState(false)
  // 계획은 오늘부터 세운다
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= todayKey

  const copy = async (how: 'replace' | 'append') => {
    await copySessionToPlan(session.id, date, how)
    onClose()
    navigate(`/workout?plan=${date}`)
  }
  const start = async () => {
    if (await getPlan(date)) setAsking(true)
    else await copy('replace')
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        {asking ? (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>이 날에 이미 계획이 있습니다</DialogTitle>
              <DialogDescription>있던 계획을 이 운동으로 바꿀까요, 뒤에 더할까요?</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Button className="h-11" onClick={() => void copy('append')}>뒤에 더하기</Button>
              <Button variant="outline" className="h-11" onClick={() => void copy('replace')}>바꾸기</Button>
              <Button variant="ghost" className="h-11" onClick={onClose}>취소</Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>계획으로 복사</DialogTitle>
              <DialogDescription>완료한 세트의 무게·횟수가 계획 세트로 들어갑니다.</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1 text-sm">
              계획할 날짜
              <Input type="date" min={todayKey} value={date} onChange={e => setDate(e.target.value)} className="h-11" />
            </label>
            <DialogFooter className="flex-row gap-2">
              <Button variant="outline" className="h-11 flex-1" onClick={onClose}>취소</Button>
              <Button className="h-11 flex-1" disabled={!ok} onClick={() => void start()}>복사</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
