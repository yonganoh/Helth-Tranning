import { BACKUP_APP, BACKUP_VERSION, backupFileName, daysSinceBackup, readBackup, type BackupFile } from './backup'

const file = (over: Partial<BackupFile> = {}): BackupFile => ({
  app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: 1_800_000_000_000,
  data: { exercises: [], sessions: [], stretches: [], bodyMetrics: [], bodyEntries: [], settings: null },
  ...over,
})

test('백업 파일 이름에 날짜가 들어간다', () => {
  expect(backupFileName(new Date(2026, 10, 28, 9, 5).getTime())).toBe('운동기록-백업-2026-11-28.json')
})

test('제대로 된 백업 글은 그대로 읽는다', () => {
  const result = readBackup(JSON.stringify(file()))
  expect(result).toEqual({ ok: true, file: file() })
})

test('JSON이 아니면 이유를 알려 준다', () => {
  expect(readBackup('안녕하세요')).toEqual({ ok: false, reason: '백업 파일이 아닙니다. 이 앱에서 내보낸 .json 파일을 골라 주세요.' })
})

test('다른 앱의 파일은 받지 않는다', () => {
  expect(readBackup(JSON.stringify({ app: 'other', version: 1, data: {} })).ok).toBe(false)
  expect(readBackup(JSON.stringify([1, 2, 3])).ok).toBe(false)
  expect(readBackup('null').ok).toBe(false)
})

test('이 앱보다 새 버전에서 만든 백업은 받지 않고 그렇다고 알려 준다', () => {
  expect(readBackup(JSON.stringify(file({ version: BACKUP_VERSION + 1 })))).toEqual({
    ok: false, reason: '이 백업은 더 새 버전의 앱에서 만든 것입니다. 앱을 새로 고친 뒤 다시 해 보세요.',
  })
})

test('목록이 빠졌거나 모양이 틀린 백업은 받지 않는다', () => {
  const broken = { ...file(), data: { ...file().data, sessions: 'x' } }
  expect(readBackup(JSON.stringify(broken)).ok).toBe(false)
  const badSession = { ...file(), data: { ...file().data, sessions: [{ id: 1 }] } }
  expect(readBackup(JSON.stringify(badSession)).ok).toBe(false)
})

test('마지막 백업 뒤 며칠 지났는지', () => {
  const now = new Date(2026, 10, 28, 9).getTime()
  expect(daysSinceBackup(null, now)).toBeNull()
  expect(daysSinceBackup(new Date(2026, 10, 28, 1).getTime(), now)).toBe(0)
  expect(daysSinceBackup(new Date(2026, 9, 20, 23).getTime(), now)).toBe(38)
})
