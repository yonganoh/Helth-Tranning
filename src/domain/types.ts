export type PartId = 'chest' | 'back' | 'shoulder' | 'arm' | 'core' | 'leg' | 'cardio'
export type RecordMode = 'weight_reps' | 'reps' | 'time' | 'time_distance'

export interface Exercise {
  id: string
  name: string
  nameEn: string | null
  part: PartId
  mode: RecordMode
  /** null이면 설정의 기본 쉬는 시간을 쓴다 */
  restSec: number | null
  featured: boolean
  favorite: boolean
  hidden: boolean
  custom: boolean
  lastUsedAt: number | null
}

export interface SetEntry {
  weight: number | null
  reps: number | null
  sec: number | null
  km: number | null
  done: boolean
}

export interface SessionItem {
  exerciseId: string
  sets: SetEntry[]
  memo: string
}

export interface Session {
  id: string
  /** YYYY-MM-DD, 시작한 날 */
  date: string
  startedAt: number
  /** null이면 진행 중 */
  endedAt: number | null
  items: SessionItem[]
  memo: string
  stretchPre: string[]
  stretchPost: string[]
}

export interface Settings {
  restDefaultSec: number
  weightStep: 1 | 2.5 | 5
  unit: 'kg' | 'lb'
  sound: boolean
  vibrate: boolean
  theme: 'system' | 'light' | 'dark'
  weekStart: 0 | 1
  partNames: Record<PartId, string>
  partColors: Record<PartId, string>
}

export interface DaySummary {
  parts: PartId[]
  minutes: number
  lines: { exerciseId: string; name: string; text: string }[]
}
