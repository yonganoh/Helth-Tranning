import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { exportBackup, lastBackupAt, markBackedUp } from '@/db/backup'
import { requestDriveBackup } from '@/db/driveSync'
import { backupFileName, daysSinceBackup, readBackup, type BackupFile } from '@/domain/backup'
import { holdNativePip, isNative, shareFile } from '@/lib/native'
import { dayLabel, RestoreDialog } from './RestoreDialog'

function saveAsFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  // 저장이 시작되기 전에 주소를 없애지 않도록 조금 기다렸다가 정리한다
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** 몇 년 치 기록도 수 MB를 넘지 않는다. 이보다 크면 다른 파일이다 */
const MAX_FILE_BYTES = 50 * 1024 * 1024

export function BackupManager() {
  // undefined: 읽는 중, null: 백업한 적 없음
  const last = useLiveQuery(async () => (await lastBackupAt()) ?? null, [])
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const backup = async () => {
    setMessage('')
    setError('')
    try {
      const now = Date.now()
      const text = JSON.stringify(await exportBackup(now))
      if (isNative) await shareFile(backupFileName(now), text)
      else saveAsFile(backupFileName(now), text)
      await markBackedUp(now)
      setMessage(isNative ? '공유 창에서 저장할 곳(드라이브, 내 파일 등)을 골랐으면 백업이 끝납니다.' : '백업 파일을 저장했습니다. 다운로드 폴더를 확인하세요.')
    } catch {
      setError('백업 파일을 저장하지 못했습니다. 다시 해 보세요.')
    }
  }

  const choose = async (file: File | undefined) => {
    setMessage('')
    setError('')
    if (!file) return
    if (file.size > MAX_FILE_BYTES) {
      setError('파일이 너무 큽니다. 이 앱에서 내보낸 백업 파일이 맞는지 확인해 주세요.')
      return
    }
    const result = readBackup(await file.text())
    if (result.ok) setPending(result.file)
    else setError(result.reason)
    if (input.current) input.current.value = ''
  }

  const days = last ? daysSinceBackup(last, Date.now()) : null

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
        <input ref={input} type="file" accept="application/json,.json" aria-label="백업 파일 고르기" onClick={holdNativePip} className="sr-only" onChange={e => void choose(e.target.files?.[0])} />
      </label>
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <RestoreDialog
        file={pending}
        onClose={() => setPending(null)}
        onResult={r => {
          if (!r.ok) return setError(r.message)
          setMessage(r.message)
          // 파일로 복원했으면 드라이브의 백업도 같은 내용으로 맞춘다
          void requestDriveBackup()
        }}
      />
    </div>
  )
}
