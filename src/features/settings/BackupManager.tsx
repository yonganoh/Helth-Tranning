import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { exportBackup, importBackup, lastBackupAt } from '@/db/backup'
import { backupFileName, daysSinceBackup, readBackup, type BackupFile } from '@/domain/backup'
import { completedItems } from '@/domain/session'

function saveAsFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const dayLabel = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
}

export function BackupManager() {
  // undefined: 읽는 중, null: 백업한 적 없음
  const last = useLiveQuery(async () => (await lastBackupAt()) ?? null, [])
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const backup = async () => {
    const now = Date.now()
    saveAsFile(backupFileName(now), JSON.stringify(await exportBackup(now)))
    setError('')
    setMessage('백업 파일을 저장했습니다. 다운로드 폴더를 확인하세요.')
  }

  const choose = async (file: File | undefined) => {
    setMessage('')
    setError('')
    if (!file) return
    const result = readBackup(await file.text())
    if (result.ok) setPending(result.file)
    else setError(result.reason)
    if (input.current) input.current.value = ''
  }

  const restore = async () => {
    if (!pending) return
    try {
      await importBackup(pending)
      setMessage('복원했습니다.')
    } catch {
      setError('복원하지 못했습니다. 기록은 바뀌지 않았습니다. 다른 백업 파일로 해 보세요.')
    }
    setPending(null)
  }

  const days = last ? daysSinceBackup(last, Date.now()) : null
  const workouts = pending ? pending.data.sessions.filter(s => s.endedAt !== null && completedItems(s).length > 0).length : 0

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {last === undefined ? '' : last === null ? '아직 백업한 적이 없습니다.' : `마지막 백업: ${days === 0 ? '오늘' : `${days}일 전`} (${dayLabel(last)})`}
      </p>
      <p className="text-xs text-muted-foreground">
        기록은 이 폰의 브라우저 안에만 있습니다. 브라우저 데이터를 지우거나 폰을 바꾸면 사라지므로, 가끔 파일로 백업해 두세요. 새 폰에서는 그 파일로 복원합니다.
      </p>
      <Button className="h-12 font-semibold" onClick={() => void backup()}>파일로 백업</Button>
      <label className="flex h-12 cursor-pointer items-center justify-center rounded-md border text-sm font-semibold">
        백업 파일로 복원
        <input ref={input} type="file" accept="application/json,.json" aria-label="백업 파일 고르기" className="sr-only" onChange={e => void choose(e.target.files?.[0])} />
      </label>
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Dialog open={pending !== null} onOpenChange={open => !open && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>이 백업으로 복원할까요?</DialogTitle>
            <DialogDescription>
              지금 이 폰에 있는 기록과 설정이 모두 백업의 것으로 바뀝니다. 되돌릴 수 없으니, 필요하면 먼저 지금 기록을 파일로 백업하세요.
            </DialogDescription>
          </DialogHeader>
          {pending && (
            <p className="text-sm">
              백업한 날: {dayLabel(pending.exportedAt)}
              <br />
              운동 {workouts}건 · 신체 기록 {pending.data.bodyEntries.length}건
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setPending(null)}>취소</Button>
            <Button variant="destructive" className="h-11" onClick={() => void restore()}>복원</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
