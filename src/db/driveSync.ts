import { readBackup, type ReadResult } from '@/domain/backup'
import { downloadBackupText, DriveError, findBackupFile, uploadBackupText, type DriveFile } from '@/lib/drive'
import { forgetGoogleToken, getGoogleToken, revokeGoogleToken } from '@/lib/google'
import { exportBackup, markBackedUp } from './backup'
import { db } from './db'

const KEY = 'drive'
/** 올리기 시작한 지 이만큼 지나도 끝나지 않으면 못 올린 것으로 본다 */
const UPLOAD_GRACE_MS = 150_000

export interface DriveState {
  /** 구글 클라우드에서 만든 OAuth 클라이언트 ID. 비밀 값이 아니다 */
  clientId: string
  connected: boolean
  /** 이 폰이 이어서 쓰는 드라이브의 백업 파일 */
  fileId: string | null
  lastAt: number | null
  /** 아직 올리지 못한 변경이 있다 */
  pending: boolean
  /** 올리는 중이면 시작한 시각 */
  uploadingSince: number | null
  error: string | null
  /**
   * 연결해 보니 드라이브에 이 폰이 만든 적 없는 백업이 이미 있다 (새 폰, 다시 설치, 다른 기기).
   * 사용자가 복원할지 덮어쓸지 고르기 전에는 아무것도 올리지 않는다.
   */
  conflict: { fileId: string; modifiedTime: string } | null
}

const EMPTY: DriveState = {
  clientId: '', connected: false, fileId: null, lastAt: null, pending: false, uploadingSince: null, error: null, conflict: null,
}

/** 구글과 주고받는 부분. 테스트에서는 가짜로 바꾼다 */
export interface DriveDeps {
  now: () => number
  getToken: (clientId: string) => Promise<string>
  /** 만료된 열쇠를 잊는다 */
  forgetToken: () => void
  /** 연결을 끊을 때 구글에 준 동의까지 거둔다. 없으면 forgetToken을 쓴다 */
  revokeToken?: () => void
  find: (token: string) => Promise<DriveFile | null>
  upload: (token: string, fileId: string | null, text: string) => Promise<DriveFile>
  download: (token: string, fileId: string) => Promise<string>
}

export const realDrive: DriveDeps = {
  now: () => Date.now(),
  getToken: getGoogleToken,
  forgetToken: forgetGoogleToken,
  revokeToken: revokeGoogleToken,
  find: token => findBackupFile(token),
  upload: (token, fileId, text) => uploadBackupText(token, fileId, text),
  download: (token, fileId) => downloadBackupText(token, fileId),
}

export async function getDriveState(): Promise<DriveState> {
  return { ...EMPTY, ...(((await db.kv.get(KEY))?.value as Partial<DriveState> | undefined) ?? {}) }
}

async function patch(change: Partial<DriveState>): Promise<DriveState> {
  return db.transaction('rw', db.kv, async () => {
    const next = { ...(await getDriveState()), ...change }
    await db.kv.put({ key: KEY, value: next })
    return next
  })
}

export async function saveDriveClientId(clientId: string): Promise<void> {
  await patch({ clientId: clientId.trim() })
}

/** 화면에 "아직 올리지 못했다"고 알릴 상태인가. 올리는 중인 잠깐은 알리지 않는다 */
export function isUploadStuck(state: DriveState, now: number): boolean {
  if (!state.connected || !state.pending) return false
  return state.uploadingSince === null || now - state.uploadingSince > UPLOAD_GRACE_MS
}

function messageOf(e: unknown): string {
  if (e instanceof DriveError && e.status === 403) {
    return '구글 드라이브가 요청을 거절했습니다 (403). 구글 클라우드에서 Google Drive API를 "사용"으로 바꿨는지 확인하세요.'
  }
  if (e instanceof TypeError) return '인터넷에 연결되지 않아 올리지 못했습니다.'
  return e instanceof Error ? e.message : '알 수 없는 오류'
}

/** 로그인이 만료됐으면(401) 열쇠를 버리고 한 번만 다시 해 본다 */
async function withToken<T>(deps: DriveDeps, clientId: string, work: (token: string) => Promise<T>): Promise<T> {
  try {
    return await work(await deps.getToken(clientId))
  } catch (e) {
    if (!(e instanceof DriveError) || !e.authExpired) throw e
    deps.forgetToken()
    return work(await deps.getToken(clientId))
  }
}

type Outcome = 'done' | 'skipped' | 'failed'

async function uploadOnce(deps: DriveDeps): Promise<Outcome> {
  const state = await getDriveState()
  // 연결하지 않았거나, 드라이브의 기존 백업을 어떻게 할지 아직 고르지 않았으면 올리지 않는다
  if (!state.connected || !state.clientId || state.conflict) return 'skipped'
  const now = deps.now()
  await patch({ pending: true, uploadingSince: now })
  try {
    const text = JSON.stringify(await exportBackup(now))
    const file = await withToken(deps, state.clientId, token => deps.upload(token, state.fileId, text))
    await markBackedUp(now)
    await patch({ fileId: file.id, lastAt: now, pending: false, uploadingSince: null, error: null })
    return 'done'
  } catch (e) {
    await patch({ pending: true, uploadingSince: null, error: messageOf(e) })
    return 'failed'
  }
}

let running: Promise<Outcome> | null = null
let again = false

/**
 * 폰의 기록 전부를 드라이브의 백업 파일에 올린다.
 * 한 번에 하나만 올리고, 올리는 도중에 또 불리면 끝난 뒤 한 번 더 올려 마지막 기록까지 담는다.
 */
export function backupToDrive(deps: DriveDeps = realDrive): Promise<Outcome> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      let result = await uploadOnce(deps)
      while (again) {
        again = false
        result = await uploadOnce(deps)
      }
      return result
    } finally {
      running = null
      again = false
    }
  })()
  return running
}

/** 기록이 바뀐 뒤에 부른다. 연결돼 있으면 올리고, 못 올리면 대기로 남긴다 */
export const requestDriveBackup = backupToDrive

/**
 * 구글 로그인을 거쳐 연결한다.
 * 드라이브에 이 폰이 모르는 백업이 이미 있으면 덮어쓰지 않고 'conflict'를 돌려준다. 없으면 바로 한 번 올린다.
 */
export async function connectDrive(deps: DriveDeps = realDrive): Promise<'connected' | 'conflict'> {
  const state = await getDriveState()
  if (!state.clientId) throw new Error('클라이언트 ID를 먼저 넣어 주세요')
  let remote: DriveFile | null
  try {
    remote = await withToken(deps, state.clientId, token => deps.find(token))
  } catch (e) {
    throw new Error(messageOf(e))
  }
  if (remote && remote.id !== state.fileId) {
    await patch({ connected: true, error: null, pending: false, conflict: { fileId: remote.id, modifiedTime: remote.modifiedTime } })
    return 'conflict'
  }
  await patch({ connected: true, error: null, conflict: null })
  if ((await backupToDrive(deps)) === 'failed') throw new Error((await getDriveState()).error ?? '드라이브에 올리지 못했습니다')
  return 'connected'
}

/** 드라이브의 기존 백업을 이 폰의 기록으로 바꾼다 (사용자가 덮어쓰기를 고른 경우) */
export async function overwriteDriveBackup(deps: DriveDeps = realDrive): Promise<Outcome> {
  const state = await getDriveState()
  if (state.conflict) await patch({ fileId: state.conflict.fileId, conflict: null })
  return backupToDrive(deps)
}

/** 드라이브의 기존 백업으로 복원을 마친 뒤 부른다. 그 파일을 이어서 쓴다 */
export async function adoptDriveBackup(): Promise<void> {
  const state = await getDriveState()
  if (state.conflict) await patch({ fileId: state.conflict.fileId, conflict: null, pending: false, error: null })
}

export async function disconnectDrive(deps: DriveDeps = realDrive): Promise<void> {
  ;(deps.revokeToken ?? deps.forgetToken)()
  await patch({ connected: false, pending: false, uploadingSince: null, error: null, conflict: null })
}

/** 드라이브의 백업을 읽어 온다. 복원은 확인을 받은 뒤 importBackup으로 한다 */
export async function loadDriveBackup(deps: DriveDeps = realDrive): Promise<ReadResult> {
  const state = await getDriveState()
  if (!state.clientId) return { ok: false, reason: '클라이언트 ID를 먼저 넣어 주세요.' }
  let text: string | null
  try {
    text = await withToken(deps, state.clientId, async token => {
      const file = await deps.find(token)
      return file ? deps.download(token, file.id) : null
    })
  } catch (e) {
    return { ok: false, reason: messageOf(e) }
  }
  if (text === null) return { ok: false, reason: '구글 드라이브에 이 앱의 백업이 없습니다.' }
  return readBackup(text)
}

const STALE_MS = 12 * 3_600_000

/** 식단처럼 자주 바뀌는 기록용: 마지막 드라이브 백업이 12시간 넘었을 때만 올린다 (구글 확인 창이 자주 뜨지 않게) */
export async function backupIfStale(deps: DriveDeps = realDrive): Promise<Outcome> {
  const state = await getDriveState()
  if (!state.connected || (state.lastAt !== null && deps.now() - state.lastAt < STALE_MS)) return 'skipped'
  return backupToDrive(deps)
}
