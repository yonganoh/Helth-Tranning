import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { importBackup } from '@/db/backup'
import { useActiveSession } from '@/db/hooks'
import type { BackupFile } from '@/domain/backup'
import { workingItems } from '@/domain/session'

export const dayLabel = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
}

interface Props {
  /** 복원할 백업. null이면 창을 닫는다 */
  file: BackupFile | null
  onClose: () => void
  onResult: (result: { ok: boolean; message: string }) => void
}

/** 복원은 되돌릴 수 없으므로, 무엇이 바뀌는지 보여 주고 확인을 받는다. 파일 복원과 드라이브 복원이 같이 쓴다 */
export function RestoreDialog({ file, onClose, onResult }: Props) {
  const active = useActiveSession()
  const [busy, setBusy] = useState(false)
  const workouts = file ? file.data.sessions.filter(s => s.endedAt !== null && workingItems(s).length > 0).length : 0

  const restore = async () => {
    if (!file || busy) return
    setBusy(true)
    try {
      await importBackup(file)
      onResult({ ok: true, message: '복원했습니다.' })
    } catch {
      onResult({ ok: false, message: '복원하지 못했습니다. 달력에서 기록을 확인하고, 다른 백업으로 다시 해 보세요.' })
    }
    setBusy(false)
    onClose()
  }

  return (
    <Dialog open={file !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>이 백업으로 복원할까요?</DialogTitle>
          <DialogDescription>
            지금 이 폰에 있는 기록과 설정이 모두 백업의 것으로 바뀝니다. 되돌릴 수 없으니, 필요하면 먼저 지금 기록을 파일로 백업하세요.
          </DialogDescription>
        </DialogHeader>
        {file && (
          <p className="text-sm">
            백업한 날: {dayLabel(file.exportedAt)}
            <br />
            운동 {workouts}건 · 신체 기록 {file.data.bodyEntries.length}건 · 식단 끼니 {file.data.meals?.length ?? 0}건
          </p>
        )}
        {active && <p className="text-sm font-semibold text-destructive">지금 진행 중인 운동도 함께 사라집니다.</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>취소</Button>
          <Button variant="destructive" className="h-11" disabled={busy} onClick={() => void restore()}>복원</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
