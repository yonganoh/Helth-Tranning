import { BACKUP_APP, BACKUP_VERSION, type BackupFile } from '@/domain/backup'
import type { Settings } from '@/domain/types'
import { db } from './db'
import { ensureSeeded } from './repo'

const LAST_BACKUP = 'lastBackupAt'

/** 폰에 있는 기록과 설정 전부를 백업 파일 모양으로 만든다 */
export async function exportBackup(now: number): Promise<BackupFile> {
  const [exercises, sessions, stretches, bodyMetrics, bodyEntries, settings] = await Promise.all([
    db.exercises.toArray(), db.sessions.toArray(), db.stretches.toArray(), db.bodyMetrics.toArray(), db.bodyEntries.toArray(),
    db.kv.get('settings'),
  ])
  await db.kv.put({ key: LAST_BACKUP, value: now })
  return {
    app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now,
    data: { exercises, sessions, stretches, bodyMetrics, bodyEntries, settings: (settings?.value as Settings | undefined) ?? null },
  }
}

export async function lastBackupAt(): Promise<number | null> {
  const row = await db.kv.get(LAST_BACKUP)
  return typeof row?.value === 'number' ? row.value : null
}

/**
 * 지금 폰에 있는 기록을 백업의 것으로 바꾼다. 한 묶음으로 처리해서, 도중에 문제가 생기면 원래 기록이 그대로 남는다.
 * 끝난 뒤 종목·스트레칭 데이터를 다시 맞춰, 백업 이후에 추가된 종목도 들어가게 한다.
 */
export async function importBackup(file: BackupFile): Promise<void> {
  const { exercises, sessions, stretches, bodyMetrics, bodyEntries, settings } = file.data
  await db.transaction('rw', [db.exercises, db.sessions, db.stretches, db.bodyMetrics, db.bodyEntries, db.kv], async () => {
    await Promise.all([db.exercises.clear(), db.sessions.clear(), db.stretches.clear(), db.bodyMetrics.clear(), db.bodyEntries.clear()])
    await db.exercises.bulkAdd(exercises)
    await db.sessions.bulkAdd(sessions)
    await db.stretches.bulkAdd(stretches)
    await db.bodyMetrics.bulkAdd(bodyMetrics)
    await db.bodyEntries.bulkAdd(bodyEntries)
    if (settings) await db.kv.put({ key: 'settings', value: settings })
    else await db.kv.delete('settings')
    await db.kv.delete('seedSignature')
  })
  await ensureSeeded()
}
