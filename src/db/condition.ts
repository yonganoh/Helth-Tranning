import { isEmpty, type Condition } from '@/domain/condition'
import { db } from './db'

export const CONDITIONS_KEY = 'conditions'

/** 아침 컨디션 기록 전부 (날짜순) */
export async function listConditions(): Promise<Condition[]> {
  const v = (await db.kv.get(CONDITIONS_KEY))?.value
  return Array.isArray(v) ? (v as Condition[]) : []
}

export async function conditionOn(date: string): Promise<Condition | null> {
  return (await listConditions()).find(c => c.date === date) ?? null
}

/** 그날 기록을 저장한다. 다 비우면 지운다 */
export async function saveCondition(c: Condition): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const rest = (await listConditions()).filter(x => x.date !== c.date)
    const next = isEmpty(c) ? rest : [...rest, c].sort((a, b) => a.date.localeCompare(b.date))
    await db.kv.put({ key: CONDITIONS_KEY, value: next })
  })
}
