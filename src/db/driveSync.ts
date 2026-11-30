import { readBackup, type ReadResult } from '@/domain/backup'
import { downloadBackupText, DriveError, findBackupFile, uploadBackupText, type DriveFile } from '@/lib/drive'
import { forgetGoogleToken, getGoogleToken } from '@/lib/google'
import { exportBackup, markBackedUp } from './backup'
import { db } from './db'

const KEY = 'drive'

export interface DriveState {
  /** 구글 클라우드에서 만든 OAuth 클라이언트 ID. 비밀 값이 아니다 */
  clientId: string
  connected: boolean
  /** 드라이브에 있는 백업 파일 */
  fileId: string | null
  lastAt: number | null
  /** 올리지 못한 변경이 있다 */
  pending: boolean
  error: string | null
}

const EMPTY: DriveState = { clientId: '', connected: false, fileId: null, lastAt: null, pending: false, error: null }

/** 구글과 주고받는 부분. 테스트에서는 가짜로 바꾼다 */
export interface DriveDeps {
  now: () => number
  getToken: (clientId: string) => Promise<string>
  forgetToken: () => void
  find: (token: string) => Promise<DriveFile | null>
  upload: (token: string, fileId: string | null, text: string) => Promise<DriveFile>
  download: (token: string, fileId: string) => Promise<string>
}

export const realDrive: DriveDeps = {
  now: () => Date.now(),
  getToken: getGoogleToken,
  forgetToken: forgetGoogleToken,
  find: token => findBackupFile(token),
  upload: (token, fileId, text) => uploadBackupText(token, fileId, text),
  download: (token, fileId) => downloadBackupText(token, fileId),
}

export async function getDriveState(): Promise<DriveState> {
  return { ...EMPTY, ...(((await db.kv.get(KEY))?.value as Partial<DriveState> | undefined) ?? {}) }
}

async function patch(change: Partial<DriveState>): Promise<DriveState> {
  const next = { ...(await getDriveState()), ...change }
  await db.kv.put({ key: KEY, value: next })
  return next
}

export async function saveDriveClientId(clientId: string): Promise<void> {
  await patch({ clientId: clientId.trim() })
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류')

/** 로그인이 만료됐으면 열쇠를 버리고 한 번만 다시 해 본다 */
async function withToken<T>(deps: DriveDeps, clientId: string, work: (token: string) => Promise<T>): Promise<T> {
  try {
    return await work(await deps.getToken(clientId))
  } catch (e) {
    if (!(e instanceof DriveError) || !e.authExpired) throw e
    deps.forgetToken()
    return work(await deps.getToken(clientId))
  }
}

/** 폰의 기록 전부를 드라이브의 백업 파일에 올린다. 연결하지 않았으면 아무것도 하지 않는다 */
export async function backupToDrive(deps: DriveDeps = realDrive): Promise<'done' | 'skipped' | 'failed'> {
  const state = await getDriveState()
  if (!state.connected || !state.clientId) return 'skipped'
  try {
    const now = deps.now()
    const text = JSON.stringify(await exportBackup(now))
    const file = await withToken(deps, state.clientId, async token => {
      const fileId = state.fileId ?? (await deps.find(token))?.id ?? null
      return deps.upload(token, fileId, text)
    })
    await markBackedUp(now)
    await patch({ fileId: file.id, lastAt: now, pending: false, error: null })
    return 'done'
  } catch (e) {
    await patch({ pending: true, error: messageOf(e) })
    return 'failed'
  }
}

/** 기록이 바뀐 뒤에 부른다. 연결돼 있으면 올리고, 못 올리면 대기로 남긴다 */
export async function requestDriveBackup(deps: DriveDeps = realDrive): Promise<'done' | 'skipped' | 'failed'> {
  const state = await getDriveState()
  if (!state.connected) return 'skipped'
  await patch({ pending: true })
  return backupToDrive(deps)
}

/** 구글 로그인을 거쳐 연결하고 바로 한 번 올린다 */
export async function connectDrive(deps: DriveDeps = realDrive): Promise<void> {
  const state = await getDriveState()
  if (!state.clientId) throw new Error('클라이언트 ID를 먼저 넣어 주세요')
  await deps.getToken(state.clientId)
  await patch({ connected: true, error: null })
  if ((await backupToDrive(deps)) === 'failed') throw new Error((await getDriveState()).error ?? '드라이브에 올리지 못했습니다')
}

export async function disconnectDrive(deps: DriveDeps = realDrive): Promise<void> {
  deps.forgetToken()
  await patch({ connected: false, pending: false, error: null })
}

/** 드라이브의 백업을 읽어 온다. 복원은 확인을 받은 뒤 importBackup으로 한다 */
export async function loadDriveBackup(deps: DriveDeps = realDrive): Promise<ReadResult> {
  const state = await getDriveState()
  if (!state.clientId) return { ok: false, reason: '클라이언트 ID를 먼저 넣어 주세요.' }
  const text = await withToken(deps, state.clientId, async token => {
    const file = await deps.find(token)
    return file ? deps.download(token, file.id) : null
  })
  if (text === null) return { ok: false, reason: '구글 드라이브에 이 앱의 백업이 없습니다.' }
  return readBackup(text)
}
