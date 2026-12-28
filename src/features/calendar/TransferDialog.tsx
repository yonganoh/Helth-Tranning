import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { requestDriveBackup } from '@/db/driveSync'
import { copySessionToPlan, getPlan, planItemsLeft, sessionsOn, transferPlan, transferSessions } from '@/db/repo'
import { parseDateKey } from '@/domain/date'

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/** 달력에서 날짜를 끌어다 놓았을 때: 그 날 운동을 복사할지 이동할지 묻는다. 기록이 있으면 기록을, 없으면 계획을 옮긴다 */
export function TransferDialog({ from, to: dropped, todayKey, onDone, onClose }: {
  from: string; to: string; todayKey: string
  onDone: (to: string) => void
  onClose: () => void
}) {
  const [to, setTo] = useState(dropped)
  const [busy, setBusy] = useState(false)
  const source = useLiveQuery(async () => {
    const sessions = await sessionsOn(from)
    const items = sessions.length > 0 ? [] : from > todayKey ? ((await getPlan(from))?.items ?? []) : await planItemsLeft(from)
    return { sessions, items }
  }, [from, todayKey])
  const target = useLiveQuery(async () => ({ key: to, records: (await sessionsOn(to)).length, plan: Boolean(await getPlan(to)) }), [to])
  if (!source || !target) return null

  const isRecord = source.sessions.length > 0
  const future = to > todayKey
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(to) && to !== from
  // 한 운동 기록은 아직 오지 않은 날로 옮길 수 없고, 계획은 지난 날에 세울 수 없다
  const canCopy = valid && (isRecord || to >= todayKey)
  const canMove = canCopy && !(isRecord && future)
  const joins = isRecord && !future ? target.records > 0 : target.plan

  const run = async (how: 'copy' | 'move') => {
    setBusy(true)
    if (!isRecord) await transferPlan(from, to, source.items, how)
    else if (future) for (const s of source.sessions) await copySessionToPlan(s.id, to, 'append')
    else await transferSessions(source.sessions.map(s => s.id), to, how, Date.now())
    void requestDriveBackup()
    onDone(to)
  }

  const note = !valid
    ? '다른 날짜를 골라 주세요.'
    : isRecord && future
      ? '아직 오지 않은 날이라 계획으로 복사합니다. 한 운동 기록은 미래로 이동할 수 없습니다.'
      : !canCopy
        ? '계획은 오늘부터 세울 수 있습니다. 오늘 이후 날짜를 골라 주세요.'
        : joins
          ? `그 날에 이미 있는 ${isRecord ? '기록은 그대로 두고 따로 더합니다' : '계획 뒤에 더합니다'}.`
          : null

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent onOpenAutoFocus={e => e.preventDefault()}>
        <DialogHeader className="text-left">
          <DialogTitle>{dayText(from)} 운동 {isRecord ? '기록' : '계획'} 옮기기</DialogTitle>
          <DialogDescription>복사하면 {dayText(from)}에도 남고, 이동하면 {dayText(from)}에서는 없어집니다. 식단은 그대로입니다.</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm">
          옮길 날짜
          <Input type="date" value={to} onChange={e => setTo(e.target.value)} className="h-11" />
        </label>
        {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-12" disabled={!canCopy || busy} onClick={() => void run('copy')}>{isRecord && future ? '계획으로 복사' : '복사'}</Button>
          <Button className="h-12" disabled={!canMove || busy} onClick={() => void run('move')}>이동</Button>
        </div>
        <Button variant="ghost" className="h-11" onClick={onClose}>취소</Button>
      </DialogContent>
    </Dialog>
  )
}
