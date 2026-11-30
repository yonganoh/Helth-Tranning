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
  /** 오픈소스 데이터의 근육 이름 (직접 만든 종목은 비어 있다) */
  primaryMuscles: string[]
  secondaryMuscles: string[]
  /** 자세 사진 경로 (오픈소스 저장소 기준) */
  images: string[]
  /** 종목 데이터가 준 이름. 사용자가 이름을 고쳤는지 가릴 때 쓴다 */
  seedName: string | null
  /** 유산소 거리 단위. 없으면 km */
  distanceUnit?: 'km' | '층'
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

export type StretchWhen = 'pre' | 'post' | 'both'

export interface Stretch {
  id: string
  name: string
  nameEn: string | null
  /** 어느 부위를 한 날 보여 줄지 */
  part: PartId
  /** 운동 전 준비용인지, 운동 후 마무리용인지, 둘 다인지 */
  when: StretchWhen
  /** 타이머 기본 시간(초) */
  sec: number
  images: string[]
  /** 흔한 동작이 먼저 나오게 하는 순서 (작을수록 먼저) */
  order: number
  /** 그날 부위와 상관없이 항상 보여 준다 (예: 무릎 관리) */
  pinned: boolean
  custom: boolean
  hidden: boolean
  seedName: string | null
}

export interface DaySummary {
  parts: PartId[]
  minutes: number
  /** 그날 한 스트레칭 수 (운동 전, 운동 후) */
  stretchPre: number
  stretchPost: number
  lines: { exerciseId: string; name: string; text: string }[]
}
