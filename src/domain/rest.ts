import { liftFor } from './form'
import type { Exercise, Settings } from './types'

export const MIN_REST_SEC = 10

export function effectiveRest(ex: Exercise, s: Settings): number {
  return ex.restSec ?? s.restDefaultSec
}

// 관절 하나만 쓰는 작은 운동
const SMALL_ID = /curl|extension|raise|fly|pushdown|kickback|shrug|pullover|crossover|face_pull|adduct|abduct|butterfly|calf|straight-arm|skull/
const SMALL_NAME = /컬|익스텐션|레이즈|플라이|푸시다운|킥백|슈러그|풀오버|크로스오버|페이스풀|어덕션|펙덱|카프|암\s*풀다운|스컬크러셔|사이드\s*레터럴/
// 데드·스쿼트라도 덜 무겁게 하는 변형
const LIGHT_ID = /dumbbell|kettlebell|goblet|split|single|one[-_]|pistol|machine|smith|hack|sissy|cable|stiff|romanian/
const LIGHT_NAME = /덤벨|케틀벨|고블릿|스플릿|싱글|원레그|원암|피스톨|머신|스미스|핵|시시|케이블|스티프|루마니안/

/** 종목 종류에 맞춘 자동 휴식의 최대: 데드·스쿼트 5분, 바벨 벤치 4분, 로우·프레스 같은 큰 운동 3분, 작은 운동 2분 */
export function defaultRestMax(ex: Pick<Exercise, 'id' | 'name' | 'part'>): number {
  const id = ex.id.toLowerCase()
  if (SMALL_ID.test(id) || SMALL_NAME.test(ex.name) || ex.part === 'core') return 120
  const lift = liftFor(ex.id, ex.name)
  const light = LIGHT_ID.test(id) || LIGHT_NAME.test(ex.name)
  if (!light && (lift === 'deadlift' || lift === 'squat')) return 300
  if (!light && lift === 'bench') return 240
  return 180
}

/** 자동 휴식의 최대. 사용자가 정한 값이 먼저다 */
export const restMaxOf = (ex: Exercise): number => ex.restMaxSec ?? defaultRestMax(ex)

export function remainingSec(endAt: number, now: number): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

export function formatClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}
