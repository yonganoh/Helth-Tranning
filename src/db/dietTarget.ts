import type { DietProfile, ManualTarget } from '@/domain/dietTarget'
import { db } from './db'

export interface DietTargetSetting {
  /** 자동 계산에 쓰는 값. 비어 있으면 자동 계산하지 않는다 */
  profile: DietProfile | null
  /** 직접 적은 목표. 비운 칸은 자동 계산값을 쓴다 */
  manual: ManualTarget
}

const KEY = 'dietTarget'
export const EMPTY_MANUAL: ManualTarget = { kcal: null, carb: null, prot: null, fat: null }

export async function getDietTarget(): Promise<DietTargetSetting> {
  const v = (await db.kv.get(KEY))?.value as Partial<DietTargetSetting> | undefined
  return { profile: v?.profile ?? null, manual: { ...EMPTY_MANUAL, ...v?.manual } }
}

export async function saveDietTarget(value: DietTargetSetting): Promise<void> {
  await db.kv.put({ key: KEY, value })
}
