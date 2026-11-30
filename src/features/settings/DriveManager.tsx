import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  adoptDriveBackup, backupToDrive, connectDrive, disconnectDrive, getDriveState, isUploadStuck, loadDriveBackup, overwriteDriveBackup,
  realDrive, saveDriveClientId, type DriveDeps,
} from '@/db/driveSync'
import { preloadGoogle } from '@/lib/google'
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
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)

  // 로그인 스크립트를 미리 받아 둔다. 버튼을 누른 뒤에 받기 시작하면 브라우저가 로그인 창을 막을 수 있다
  const useReal = deps === realDrive
  useEffect(() => {
    if (useReal) preloadGoogle()
  }, [useReal])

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
      const result = await connectDrive(deps)
      return result === 'connected' ? '연결했고, 지금 기록을 드라이브에 올렸습니다.' : undefined
    })

  const overwrite = () =>
    run(async () => {
      setConfirmOverwrite(false)
      if ((await overwriteDriveBackup(deps)) !== 'done') throw new Error((await getDriveState()).error ?? '드라이브에 올리지 못했습니다')
      return '이 폰의 기록을 드라이브에 올렸습니다.'
    })

  const backupNow = () =>
    run(async () => {
      const result = await backupToDrive(deps)
      if (result === 'failed') throw new Error((await getDriveState()).error ?? '드라이브에 올리지 못했습니다')
      return result === 'done' ? '드라이브에 올렸습니다.' : undefined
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
      {state.connected && state.conflict ? (
        <>
          <p role="alert" className="text-sm font-semibold">
            드라이브에 이미 백업이 있습니다 ({dayLabel(Date.parse(state.conflict.modifiedTime) || Date.now())} 저장).
          </p>
          <p className="text-xs text-muted-foreground">
            새 폰이거나 앱을 다시 설치했다면 「드라이브 백업으로 복원」을 고르세요. 고르기 전에는 아무것도 올리지 않습니다.
          </p>
          <Button className="h-12 font-semibold" disabled={busy} onClick={() => void restore()}>드라이브 백업으로 복원</Button>
          <Button variant="outline" className="h-12" disabled={busy} onClick={() => setConfirmOverwrite(true)}>이 폰의 기록으로 덮어쓰기</Button>
          <Button variant="outline" className="h-12" disabled={busy} onClick={() => void run(() => disconnectDrive(deps))}>연결 끊기</Button>
        </>
      ) : state.connected ? (
        <>
          <p className="text-sm">
            {state.lastAt
              ? `마지막 드라이브 백업: ${days === 0 ? '오늘' : `${days}일 전`} (${dayLabel(state.lastAt)})`
              : '아직 드라이브에 올린 적이 없습니다.'}
          </p>
          <p className="text-xs text-muted-foreground">운동이나 신체 기록을 저장할 때마다 자동으로 올립니다.</p>
          <p className="text-xs text-muted-foreground">
            올릴 때 구글 확인 창이 잠깐 떴다 닫힐 수 있습니다. 창이 막혀 올리지 못하면 달력과 여기에 알림이 뜨니 「지금 백업」을 눌러 주세요.
          </p>
          {isUploadStuck(state, Date.now()) && (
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
            내 구글 드라이브에 백업 파일 하나를 두고 자동으로 갱신합니다. 구글 클라우드에서 만든 클라이언트 ID가 필요합니다. 새 폰에서 같은 ID로 연결하면, 드라이브에 있던 백업을 덮어쓰지 않고 복원할지 먼저 묻습니다.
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
      <RestoreDialog
        file={pending}
        onClose={() => setPending(null)}
        onResult={r => {
          if (!r.ok) return setError(r.message)
          // 드라이브의 백업으로 맞췄으니, 이제 그 파일을 이어서 쓴다
          void adoptDriveBackup()
          setMessage(r.message)
        }}
      />
      <Dialog open={confirmOverwrite} onOpenChange={setConfirmOverwrite}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>드라이브의 백업을 덮어쓸까요?</DialogTitle>
            <DialogDescription>
              드라이브에 있던 백업이 지금 이 폰의 기록으로 바뀝니다. 이 폰에 기록이 거의 없다면 덮어쓰지 말고 복원을 고르세요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirmOverwrite(false)}>취소</Button>
            <Button variant="destructive" className="h-11" onClick={() => void overwrite()}>덮어쓰기</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
