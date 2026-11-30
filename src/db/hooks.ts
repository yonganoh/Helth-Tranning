import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS } from '@/domain/parts'
import type { Exercise, Session, Settings, Stretch } from '@/domain/types'
import { allExercisesMap, allStretches, getActiveSession, getSettings } from './repo'

const EMPTY = new Map<string, Exercise>()

export function useSettings(): Settings {
  return useLiveQuery(getSettings, []) ?? DEFAULT_SETTINGS
}

export function useExercisesMap(): Map<string, Exercise> {
  return useLiveQuery(allExercisesMap, []) ?? EMPTY
}

/** undefined: 읽는 중, null: 진행 중인 운동 없음 */
export function useActiveSession(): Session | null | undefined {
  return useLiveQuery(async () => (await getActiveSession()) ?? null, [])
}

const NO_STRETCHES: Stretch[] = []

export function useStretches(): Stretch[] {
  return useLiveQuery(allStretches, []) ?? NO_STRETCHES
}
