import type { Lift } from './form'

export type StretchKind = 'roll' | 'mobility' | 'activation'

export type PartId = 'chest' | 'back' | 'shoulder' | 'arm' | 'core' | 'leg' | 'cardio'
/** assist_reps: 보조 무게 × 횟수 (어시스트 머신). 체중을 알면 실제 무게 = 체중 − 보조, 모르면 보조 무게만 본다 */
export type RecordMode = 'weight_reps' | 'assist_reps' | 'reps' | 'time' | 'time_distance'

export interface Exercise {
  id: string
  name: string
  nameEn: string | null
  part: PartId
  mode: RecordMode
  /** null이면 설정의 기본 쉬는 시간을 쓴다 */
  restSec: number | null
  /** 탑세트·백오프의 자동 휴식이 넘지 않을 초. 없으면 종목 종류에 맞춘 값 (restMaxOf) */
  restMaxSec?: number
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
  /** 사진을 빌려 온 종목의 id (사진이 없는 종목에 비슷한 종목 사진을 넣었을 때). 'none'이면 사진을 넣지 않기로 한 것 */
  imageFrom?: string
  /** 사용자가 직접 넣은 자세 영상 주소. 없으면 기본 영상이나 유튜브 검색 */
  videoUrl?: string
  /** 종목 데이터가 준 이름. 사용자가 이름을 고쳤는지 가릴 때 쓴다 */
  seedName: string | null
  /** 유산소 거리 단위. 없으면 km */
  distanceUnit?: 'km' | '층'
  /** 무게를 lb로 적는다(칸에는 kg으로 보인다) */
  lbInput?: boolean
  /** 횟수 범위. 지난번 모든 세트가 max회를 채우면 다음에 무게를 올리고 min회부터 */
  repRange?: RepRange
  /** 메인 종목으로 할 때 마지막으로 쓴 운동법과, 이 종목에서 고친 숫자 */
  method?: MethodId
  methodConfig?: Partial<MethodConfig>
}

/** 세트의 종류. 없으면 보통 세트다 */
export type SetKind = 'warmup' | 'top' | 'backoff' | 'drop' | 'rest_pause'

/** 메인 종목에서 고르는 운동법 */
export type MethodId = 'top_backoff' | 'straight' | 'drop' | 'pyramid' | 'five_by_five' | 'rest_pause'

/** 운동법의 숫자들. 종목마다 따로 고칠 수 있다 */
export interface MethodConfig {
  /** 탑세트 목표 횟수 범위 */
  topMin: number
  topMax: number
  backoffSets: number
  backoffReps: number
  /** 백오프 무게: 추정 1회 최대 무게의 몇 %인가 */
  backoffPct: number
  /** 메인 종목 앞에 워밍업 세트를 넣는다 */
  warmup: boolean
  /** 기본 세트·드랍세트의 세트 수와 목표 횟수 범위 */
  sets: number
  repMin: number
  repMax: number
  /** 드랍할 때마다 낮추는 비율(%)과 드랍 횟수 */
  dropPct: number
  drops: number
  /** 레스트-포즈: 세 번의 횟수 합 목표 */
  rpTarget: number
  /** 올리고 내리는 폭(kg). null이면 설정의 무게 증감 단위 */
  step: number | null
}

export interface SetEntry {
  weight: number | null
  reps: number | null
  sec: number | null
  km: number | null
  done: boolean
  kind?: SetKind
  /** 앱이 계산해 넣은 백오프 무게다. 사용자가 손으로 고치면 false가 되어 다시 계산하지 않는다 */
  auto?: boolean
  /** 이 세트를 마친 뒤 쉬는 초. 없으면 종목의 쉬는 시간 */
  restSec?: number
  /** 쉬는 시간을 앱이 세트 종류·횟수로 정한다. big은 데드·스쿼트처럼 더 쉬어야 하는 종목. restSec을 직접 적으면 그 값이 먼저다 */
  restAuto?: 'normal' | 'big'
  /** 계획한 횟수. 그보다 적게 했을 때만 남는다 */
  target?: number
  /** 계획한 횟수를 못 채운 세트 */
  failed?: boolean
  /** RIR: 더 할 수 있었던 횟수 (0이면 한계까지 함) */
  rir?: number
}

/** 그 날 할 운동 계획. 날짜마다 하나. 세트는 늘 미완료다. 실제 기록이 아니므로 통계·추천에 쓰지 않는다 */
/** 부위별로 저장해 두고 한 번에 불러오는 종목 묶음 */
export interface Routine {
  id: string
  part: PartId
  name: string
  exerciseIds: string[]
  /** 종목별로 저장한 세트(무게·횟수 등). 없거나 빠진 종목은 지난 기록으로 채운다 */
  sets?: Record<string, SetEntry[]>
  /** 종목별로 저장한 메모. 빈 메모는 넣지 않는다 */
  memos?: Record<string, string>
  /** 슈퍼세트로 묶은 종목들 (종목 id 묶음) */
  supersets?: string[][]
}

export interface Plan {
  date: string
  items: SessionItem[]
}

export interface SessionItem {
  exerciseId: string
  sets: SetEntry[]
  memo: string
  /** 그날의 메인 종목. 추천 무게와 운동법은 메인 종목에만 쓴다 */
  main?: boolean
  method?: MethodId
  /** 슈퍼세트 묶음 표시. 붙어 있고 같은 값인 종목끼리 번갈아 한다 */
  superset?: string
  /** 횟수 범위를 다 채워 무게를 올려 깐 종목: 올리기 전과 후 무게 */
  progressed?: { from: number; to: number; held?: true }
}

export interface RepRange {
  min: number
  max: number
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
  /** 루틴에서 불러온 종목(종목 id → 루틴 id). 운동을 저장하면 그 루틴의 그 종목 무게·횟수·휴식이 이번 기록으로 바뀐다 */
  routineSources?: Record<string, string>
}

export interface Settings {
  restDefaultSec: number
  weightStep: 1 | 2.5 | 5
  unit: 'kg' | 'lb'
  sound: boolean
  vibrate: boolean
  /** 휴식이 끝나면 휴대폰 알림으로도 알린다 (화면이 꺼져 있거나 다른 앱을 볼 때) */
  notify: boolean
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
  /** 늘려 주는 근육. 앞이 주 근육. 직접 만든 동작에는 없다 */
  muscles?: string[]
  /** 흔한 동작이 먼저 나오게 하는 순서 (작을수록 먼저) */
  order: number
  /** 그날 부위와 상관없이 항상 보여 준다 (예: 무릎 관리) */
  pinned: boolean
  /** 운동 전 루틴에서의 역할: 폼롤러 → 가동성 → 활성화 순서로 한다 */
  kind?: StretchKind
  /** 이 동작이 맞는 주요 종목 (스쿼트·데드리프트·벤치프레스·오버헤드프레스) */
  lifts?: Lift[]
  /** 횟수로 하는 동작이면 횟수 (예: "좌우 각 5회"). 없으면 시간(sec)으로 한다 */
  reps?: string
  /** 한 줄 설명. 사진이 없는 동작의 자세 안내 */
  cue?: string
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

/** 신체 탭의 기록 항목 (몸무게, 골격근량 등) */
export interface BodyMetric {
  id: string
  name: string
  unit: string
  order: number
  hidden: boolean
}

/** 어느 날의 한 항목 값. 항목마다 하루에 하나다 */
export interface BodyEntry {
  id: string
  metricId: string
  date: string
  value: number
}

/** 영양 값. 음식에서는 100g(ml)당, 기록에서는 먹은 양의 값이다. 당류·나트륨은 없는 음식도 있다 */
export interface Nutrients {
  kcal: number
  carb: number
  prot: number
  fat: number
  sugar: number | null
  sodium: number | null
}

/** 끼니에 넣은 음식 하나. 고른 순간의 100g(ml)당 값을 함께 둬서, 나중에 음식 정보가 바뀌어도 기록은 그대로다 */
export interface MealItem {
  /** 식약처 음식 코드 또는 내 음식 id. 음식을 지웠으면 그대로 두되 찾지 못할 수 있다 */
  foodId: string
  name: string
  unit: 'g' | 'ml'
  /** 먹은 양 (g 또는 ml) */
  amount: number
  per100: Nutrients
  /** 미리 세운 계획이고 아직 먹지 않았다. 합계·통계에 넣지 않는다 */
  planned?: true
}

/** 한 끼. 개수는 정해져 있지 않고, 시각 순으로 보인다 */
export interface Meal {
  id: string
  date: string
  /** 먹은 시각: 그날 0시부터 지난 분 */
  at: number
  /** 비어 있으면 "1끼 · 10:40"처럼 보인다 */
  name: string
  items: MealItem[]
}

/** 직접 만든 음식. 영양 값은 100g(ml)당으로 바꿔 둔다 */
export interface MyFood extends Nutrients {
  id: string
  name: string
  unit: 'g' | 'ml'
  /** 1개·1인분의 양 */
  serving: number | null
  /** 재료를 묶어 만든 음식이면 그 재료 */
  ingredients: MealItem[] | null
}
