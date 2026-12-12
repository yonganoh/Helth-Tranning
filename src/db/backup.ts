import { BACKUP_APP, BACKUP_VERSION, normalizeBackup, type BackupFile } from '@/domain/backup'
import type { Condition } from '@/domain/condition'
import type { Settings } from '@/domain/types'
import { db } from './db'
import { ensureSeeded } from './repo'

const LAST_BACKUP = 'lastBackupAt'
const DIET_TARGET = 'dietTarget'
const DIET_PREFS = 'dietPrefs'
const CONDITIONS = 'conditions'

/** 폰에 있는 기록과 설정 전부를 백업 파일 모양으로 만든다. 저장을 마친 뒤 markBackedUp을 따로 부른다 */
export async function exportBackup(now: number): Promise<BackupFile> {
  const [exercises, sessions, stretches, bodyMetrics, bodyEntries, settings, meals, myFoods, target, prefs, plans, routines, conditions] = await Promise.all([
    db.exercises.toArray(), db.sessions.toArray(), db.stretches.toArray(), db.bodyMetrics.toArray(), db.bodyEntries.toArray(),
    db.kv.get('settings'), db.meals.toArray(), db.myFoods.toArray(), db.kv.get(DIET_TARGET), db.kv.get(DIET_PREFS), db.plans.toArray(),
    db.routines.toArray(), db.kv.get(CONDITIONS),
  ])
  return {
    app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now,
    data: {
      exercises, sessions, stretches, bodyMetrics, bodyEntries, settings: (settings?.value as Settings | undefined) ?? null,
      meals, myFoods, plans, routines, diet: { target: target?.value ?? null, prefs: prefs?.value ?? null },
      conditions: Array.isArray(conditions?.value) ? (conditions.value as Condition[]) : [],
    },
  }
}

/** 백업을 실제로 저장한 뒤에 부른다 (파일 저장, 드라이브 올리기 등) */
export async function markBackedUp(now: number): Promise<void> {
  await db.kv.put({ key: LAST_BACKUP, value: now })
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
  const { exercises, sessions, stretches, bodyMetrics, bodyEntries, settings, meals, myFoods, plans, routines, diet, conditions } = normalizeBackup(file).data
  const tables = [db.exercises, db.sessions, db.stretches, db.bodyMetrics, db.bodyEntries, db.meals, db.myFoods, db.plans, db.routines, db.kv]
  await db.transaction('rw', tables, async () => {
    await Promise.all([
      db.exercises.clear(), db.sessions.clear(), db.stretches.clear(), db.bodyMetrics.clear(), db.bodyEntries.clear(), db.meals.clear(),
      db.myFoods.clear(), db.plans.clear(), db.routines.clear(),
    ])
    await db.meals.bulkAdd(meals ?? [])
    await db.myFoods.bulkAdd(myFoods ?? [])
    await db.plans.bulkAdd(plans ?? [])
    await db.routines.bulkAdd(routines ?? [])
    for (const [key, value] of [[DIET_TARGET, diet?.target], [DIET_PREFS, diet?.prefs], [CONDITIONS, conditions?.length ? conditions : null]] as const) {
      if (value) await db.kv.put({ key, value })
      else await db.kv.delete(key)
    }
    await db.exercises.bulkAdd(exercises)
    await db.sessions.bulkAdd(sessions)
    await db.stretches.bulkAdd(stretches)
    await db.bodyMetrics.bulkAdd(bodyMetrics)
    await db.bodyEntries.bulkAdd(bodyEntries)
    if (settings) await db.kv.put({ key: 'settings', value: settings })
    else await db.kv.delete('settings')
    await db.kv.delete('seedSignature')
    // 이 폰의 기록은 이제 그 백업과 같으므로, 백업한 때를 그대로 물려받는다
    await db.kv.put({ key: LAST_BACKUP, value: file.exportedAt })
  })
  clearTimerKeys()
  await ensureSeeded()
}

/** 복원 전 운동에 딸려 있던 스톱워치·휴식 타이머 표시를 지운다 */
function clearTimerKeys() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('stopwatch:')) localStorage.removeItem(key)
    sessionStorage.removeItem('restEndAt')
    sessionStorage.removeItem('restSource')
  } catch {
    // 저장소를 못 쓰는 환경이면 지울 것도 없다
  }
}
