import { resetDb, seedFinished, BENCH } from '@/test/fixtures'
import { DriveError } from '@/lib/drive'
import { lastBackupAt } from './backup'
import { backupToDrive, connectDrive, disconnectDrive, getDriveState, loadDriveBackup, requestDriveBackup, saveDriveClientId, type DriveDeps } from './driveSync'
import { sessionsOn } from './repo'

const NOW = new Date(2026, 10, 28, 9).getTime()
let stored: { id: string; text: string } | null
let failWith: Error | null
let tokenCalls: number

const deps = (): DriveDeps => ({
  now: () => NOW,
  getToken: async () => {
    tokenCalls++
    if (failWith) throw failWith
    return 'tok'
  },
  forgetToken: () => {},
  find: async () => (stored ? { id: stored.id, modifiedTime: 't' } : null),
  upload: async (_token, fileId, text) => {
    stored = { id: fileId ?? 'file-1', text }
    return { id: stored.id, modifiedTime: 't' }
  },
  download: async () => stored?.text ?? '',
})

beforeEach(async () => {
  stored = null
  failWith = null
  tokenCalls = 0
  await resetDb()
  await seedFinished('2026-11-20', [[BENCH, [[60, 10]]]])
})

test('처음에는 연결되어 있지 않고, 연결 전에는 올리지 않는다', async () => {
  expect(await getDriveState()).toMatchObject({ clientId: '', connected: false, pending: false })
  expect(await backupToDrive(deps())).toBe('skipped')
  expect(stored).toBeNull()
})

test('클라이언트 ID 없이 연결하면 이유를 알려 준다', async () => {
  await expect(connectDrive(deps())).rejects.toThrow('클라이언트 ID를 먼저 넣어 주세요')
})

test('연결하면 바로 한 번 올리고, 파일과 백업 시각을 기억한다', async () => {
  await saveDriveClientId('  abc.apps.googleusercontent.com ')
  await connectDrive(deps())
  expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
  expect(await getDriveState()).toMatchObject({
    clientId: 'abc.apps.googleusercontent.com', connected: true, fileId: 'file-1', lastAt: NOW, pending: false, error: null,
  })
  expect(await lastBackupAt()).toBe(NOW)
})

test('드라이브에 이미 백업 파일이 있으면 새로 만들지 않고 그 파일을 쓴다', async () => {
  stored = { id: 'old-file', text: '{}' }
  await saveDriveClientId('abc')
  await connectDrive(deps())
  expect(stored.id).toBe('old-file')
  expect((await getDriveState()).fileId).toBe('old-file')
})

test('올리지 못하면 대기 상태로 남고, 다음에 다시 올리면 풀린다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  failWith = new Error('구글 로그인 창이 막혔습니다')
  expect(await requestDriveBackup(deps())).toBe('failed')
  expect(await getDriveState()).toMatchObject({ connected: true, pending: true, error: '구글 로그인 창이 막혔습니다' })
  failWith = null
  expect(await backupToDrive(deps())).toBe('done')
  expect(await getDriveState()).toMatchObject({ pending: false, error: null })
})

test('연결하지 않았으면 기록이 바뀌어도 아무것도 하지 않는다', async () => {
  expect(await requestDriveBackup(deps())).toBe('skipped')
  expect(tokenCalls).toBe(0)
  expect((await getDriveState()).pending).toBe(false)
})

test('로그인이 만료됐으면 열쇠를 버리고 한 번 더 해 본다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  let first = true
  const d = deps()
  const upload = d.upload
  d.upload = async (...args) => {
    if (first) {
      first = false
      throw new DriveError(401)
    }
    return upload(...args)
  }
  const forget = vi.fn()
  d.forgetToken = forget
  expect(await backupToDrive(d)).toBe('done')
  expect(forget).toHaveBeenCalledTimes(1)
})

test('드라이브의 백업을 읽어 복원할 수 있는 모양으로 돌려준다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  const result = await loadDriveBackup(deps())
  expect(result.ok && result.file.data.sessions).toHaveLength(1)
})

test('드라이브에 백업이 없으면 그렇다고 알려 준다', async () => {
  await saveDriveClientId('abc')
  expect(await loadDriveBackup(deps())).toEqual({ ok: false, reason: '구글 드라이브에 이 앱의 백업이 없습니다.' })
})

test('연결을 끊으면 더 올리지 않지만 폰의 기록과 클라이언트 ID는 남는다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  await disconnectDrive(deps())
  expect(await getDriveState()).toMatchObject({ clientId: 'abc', connected: false, pending: false })
  expect(await backupToDrive(deps())).toBe('skipped')
  expect(await sessionsOn('2026-11-20')).toHaveLength(1)
})
