import type { BodyEntry, BodyMetric, Exercise, Session, Settings, Stretch } from './types'

export const BACKUP_APP = 'workout-log'
export const BACKUP_VERSION = 1

/** 백업 파일의 모양. 파일로 내보낼 때와 드라이브에 올릴 때 같은 형식을 쓴다 */
export interface BackupFile {
  app: typeof BACKUP_APP
  version: number
  exportedAt: number
  data: {
    exercises: Exercise[]
    sessions: Session[]
    stretches: Stretch[]
    bodyMetrics: BodyMetric[]
    bodyEntries: BodyEntry[]
    settings: Settings | null
  }
}

export function backupFileName(now: number): string {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `운동기록-백업-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

const NOT_BACKUP = '백업 파일이 아닙니다. 이 앱에서 내보낸 .json 파일을 골라 주세요.'
const TOO_NEW = '이 백업은 더 새 버전의 앱에서 만든 것입니다. 앱을 새로 고친 뒤 다시 해 보세요.'
const BROKEN = '백업 파일의 내용이 손상되었습니다. 다른 백업 파일로 해 보세요.'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const rowsWithId = (v: unknown): boolean => Array.isArray(v) && v.every(r => isRecord(r) && typeof r.id === 'string')

export type ReadResult = { ok: true; file: BackupFile } | { ok: false; reason: string }

/** 파일의 글을 읽어 백업인지 확인한다. 받아들일 수 없으면 이유를 돌려준다 */
export function readBackup(text: string): ReadResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, reason: NOT_BACKUP }
  }
  if (!isRecord(parsed) || parsed.app !== BACKUP_APP || typeof parsed.version !== 'number') return { ok: false, reason: NOT_BACKUP }
  if (parsed.version > BACKUP_VERSION) return { ok: false, reason: TOO_NEW }
  const data = parsed.data
  if (!isRecord(data)) return { ok: false, reason: BROKEN }
  const lists = ['exercises', 'sessions', 'stretches', 'bodyMetrics', 'bodyEntries'] as const
  if (!lists.every(k => rowsWithId(data[k]))) return { ok: false, reason: BROKEN }
  const sessionsOk = (data.sessions as Record<string, unknown>[]).every(
    s => typeof s.date === 'string' && typeof s.startedAt === 'number' && Array.isArray(s.items),
  )
  if (!sessionsOk || (data.settings !== null && !isRecord(data.settings))) return { ok: false, reason: BROKEN }
  return { ok: true, file: parsed as unknown as BackupFile }
}

/** 마지막 백업 뒤 지난 날 수. 백업한 적이 없으면 null */
export function daysSinceBackup(lastAt: number | null, now: number): number | null {
  if (lastAt === null) return null
  return Math.max(0, Math.floor((now - lastAt) / 86_400_000))
}
