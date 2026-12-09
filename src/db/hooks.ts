import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { BODY_WEIGHT_ID, bodyWeightOn } from '@/domain/body'
import { DEFAULT_SETTINGS } from '@/domain/parts'
import type { BodyEntry, Exercise, Session, Settings, Stretch } from '@/domain/types'
import { db } from './db'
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

const NO_ENTRIES: BodyEntry[] = []

/** 날짜를 주면 그날의 체중(신체 탭 몸무게)을 돌려준다. 몸무게 기록이 없으면 null */
export function useBodyWeightAt(): (date: string) => number | null {
  const entries = useLiveQuery(() => db.bodyEntries.where('metricId').equals(BODY_WEIGHT_ID).toArray(), []) ?? NO_ENTRIES
  return useCallback((date: string) => bodyWeightOn(entries, date), [entries])
}
