import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  backupToDrive, connectDrive, disconnectDrive, getDriveState, loadDriveBackup, realDrive, saveDriveClientId, type DriveDeps,
} from '@/db/driveSync'
import { daysSinceBackup, type BackupFile } from '@/domain/backup'
import { dayLabel, RestoreDialog } from './RestoreDialog'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류')

export function DriveManager({ deps = realDrive }: { deps?: DriveDeps }) {
  const state = useLiveQuery(getDriveState, [])
  const [clientId, setClientId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState<BackupFile | null>(null)
  if (!state) return null

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const done = await work()
      if (done) setMessage(done)
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }

  const connect = () =>
    run(async () => {
      if (clientId !== null) await saveDriveClientId(clientId)
      await connectDrive(deps)
      return '연결했고, 지금 기록을 드라이브에 올렸습니다.'
    })

  const backupNow = () =>
    run(async () => {
      if ((await backupToDrive(deps)) === 'failed') throw new Error((await getDriveState()).error ?? '드라이브에 올리지 못했습니다')
      return '드라이브에 올렸습니다.'
    })

  const restore = () =>
    run(async () => {
      const result = await loadDriveBackup(deps)
      if (!result.ok) throw new Error(result.reason)
      setPending(result.file)
    })

  const days = state.lastAt ? daysSinceBackup(state.lastAt, Date.now()) : null

  return (
    <div className="flex flex-col gap-3">
      {state.connected ? (
        <>
          <p className="text-sm">
            {state.lastAt
              ? `마지막 드라이브 백업: ${days === 0 ? '오늘' : `${days}일 전`} (${dayLabel(state.lastAt)})`
              : '아직 드라이브에 올린 적이 없습니다.'}
          </p>
          <p className="text-xs text-muted-foreground">운동이나 신체 기록을 저장할 때마다 자동으로 올립니다.</p>
          {state.pending && (
            <p role="alert" className="text-sm text-destructive">
              아직 드라이브에 올리지 못한 기록이 있습니다{state.error ? ` (${state.error})` : ''}. 「지금 백업」을 눌러 주세요.
            </p>
          )}
          <Button className="h-12 font-semibold" disabled={busy} onClick={() => void backupNow()}>지금 백업</Button>
          <Button variant="outline" className="h-12" disabled={busy} onClick={() => void restore()}>드라이브에서 복원</Button>
          <Button variant="outline" className="h-12" disabled={busy} onClick={() => void run(() => disconnectDrive(deps))}>연결 끊기</Button>
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            내 구글 드라이브에 백업 파일 하나를 두고 자동으로 갱신합니다. 구글 클라우드에서 만든 클라이언트 ID가 필요합니다. 새 폰에서는 같은 ID로 연결한 뒤 「드라이브에서 복원」을 누릅니다.
          </p>
          <Input
            aria-label="구글 클라이언트 ID"
            placeholder="…apps.googleusercontent.com"
            value={clientId ?? state.clientId}
            onChange={e => setClientId(e.target.value)}
            onBlur={() => clientId !== null && void saveDriveClientId(clientId)}
            autoCapitalize="none"
            autoCorrect="off"
            className="h-11"
          />
          <Button className="h-12 font-semibold" disabled={busy} onClick={() => void connect()}>구글 드라이브 연결</Button>
          {state.clientId && (
            <Button variant="outline" className="h-12" disabled={busy} onClick={() => void restore()}>드라이브에서 복원</Button>
          )}
        </>
      )}
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <RestoreDialog file={pending} onClose={() => setPending(null)} onResult={r => (r.ok ? setMessage(r.message) : setError(r.message))} />
    </div>
  )
}
