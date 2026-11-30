import { resetDb, seedFinished, BENCH } from '@/test/fixtures'
import { DriveError } from '@/lib/drive'
import { lastBackupAt } from './backup'
import {
  adoptDriveBackup, backupIfStale, backupToDrive, connectDrive, disconnectDrive, getDriveState, isUploadStuck, loadDriveBackup, overwriteDriveBackup,
  requestDriveBackup, saveDriveClientId, type DriveDeps,
} from './driveSync'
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
  expect(await connectDrive(deps())).toBe('connected')
  expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
  expect(await getDriveState()).toMatchObject({
    clientId: 'abc.apps.googleusercontent.com', connected: true, fileId: 'file-1', lastAt: NOW, pending: false, error: null,
  })
  expect(await lastBackupAt()).toBe(NOW)
})

describe('드라이브에 이미 백업이 있을 때 (새 폰, 다시 설치)', () => {
  beforeEach(async () => {
    stored = { id: 'old-file', text: '{"precious":true}' }
    await saveDriveClientId('abc')
  })

  test('연결해도 덮어쓰지 않고 어떻게 할지 고르게 한다', async () => {
    expect(await connectDrive(deps())).toBe('conflict')
    expect(stored!.text).toBe('{"precious":true}')
    expect(await getDriveState()).toMatchObject({ connected: true, conflict: { fileId: 'old-file' }, fileId: null })
  })

  test('고르기 전에는 운동을 저장해도 올리지 않는다', async () => {
    await connectDrive(deps())
    expect(await requestDriveBackup(deps())).toBe('skipped')
    expect(await backupToDrive(deps())).toBe('skipped')
    expect(stored!.text).toBe('{"precious":true}')
  })

  test('이 폰의 기록으로 덮어쓰기를 고르면 그 파일에 올린다', async () => {
    await connectDrive(deps())
    expect(await overwriteDriveBackup(deps())).toBe('done')
    expect(stored!.id).toBe('old-file')
    expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
    expect(await getDriveState()).toMatchObject({ conflict: null, fileId: 'old-file', pending: false })
  })

  test('드라이브 백업으로 복원한 뒤에는 그 파일을 이어서 쓴다', async () => {
    await connectDrive(deps())
    await adoptDriveBackup()
    expect(await getDriveState()).toMatchObject({ conflict: null, fileId: 'old-file' })
    expect(await backupToDrive(deps())).toBe('done')
    expect(stored!.id).toBe('old-file')
  })

  test('같은 폰에서 끊었다 다시 연결하면 묻지 않는다', async () => {
    await connectDrive(deps())
    await overwriteDriveBackup(deps())
    await disconnectDrive(deps())
    expect(await connectDrive(deps())).toBe('connected')
  })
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

test('로그인이 만료됐으면(401) 열쇠를 버리고 한 번 더 해 본다', async () => {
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

test('권한 문제(403)는 다시 로그인하지 않고 원인을 알려 준다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  const d = deps()
  d.upload = async () => {
    throw new DriveError(403)
  }
  const forget = vi.fn()
  d.forgetToken = forget
  expect(await backupToDrive(d)).toBe('failed')
  expect(forget).not.toHaveBeenCalled()
  expect((await getDriveState()).error).toContain('Google Drive API')
})

test('올리는 동안에는 "못 올렸다"로 보지 않고, 끝나면 표시가 사라진다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  const d = deps()
  let release!: () => void
  const upload = d.upload
  d.upload = async (...args) => {
    await new Promise<void>(r => (release = r))
    return upload(...args)
  }
  const running = requestDriveBackup(d)
  await vi.waitFor(async () => expect((await getDriveState()).uploadingSince).toBe(NOW))
  expect(isUploadStuck(await getDriveState(), NOW + 10_000)).toBe(false)
  expect(isUploadStuck(await getDriveState(), NOW + 300_000)).toBe(true)
  release()
  expect(await running).toBe('done')
  expect(await getDriveState()).toMatchObject({ pending: false, uploadingSince: null })
})

test('동시에 두 번 부르면 한 번에 하나씩 올리고, 마지막 기록까지 올라간다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  const d = deps()
  let active = 0
  let maxActive = 0
  let uploads = 0
  const upload = d.upload
  d.upload = async (...args) => {
    active++
    uploads++
    maxActive = Math.max(maxActive, active)
    await new Promise(r => setTimeout(r, 20))
    active--
    return upload(...args)
  }
  const first = requestDriveBackup(d)
  await seedFinished('2026-11-21', [[BENCH, [[65, 5]]]])
  const second = requestDriveBackup(d)
  expect(await Promise.all([first, second])).toEqual(['done', 'done'])
  expect(maxActive).toBe(1)
  expect(uploads).toBeGreaterThanOrEqual(2)
  expect(JSON.parse(stored!.text).data.sessions).toHaveLength(2)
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

test('식단 저장처럼 자주 하는 일은 마지막 드라이브 백업이 12시간 넘었을 때만 올린다', async () => {
  await saveDriveClientId('abc')
  await connectDrive(deps())
  const before = stored!.text
  expect(await backupIfStale(deps())).toBe('skipped')
  expect(stored!.text).toBe(before)
  const later = { ...deps(), now: () => NOW + 13 * 3_600_000 }
  expect(await backupIfStale(later)).toBe('done')
})
