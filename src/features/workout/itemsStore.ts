import { getPlan, getSession, updatePlan, updateSession } from '@/db/repo'
import { normalizeSupersets } from '@/domain/superset'
import type { Session, SessionItem } from '@/domain/types'

/** 종목 카드가 읽고 고치는 곳. 실제 운동(세션)과 운동 계획이 같은 카드를 쓴다 */
export interface ItemsStore {
  /** 세션 id 또는 plan:<날짜> */
  key: string
  items: SessionItem[]
  /** 저장된 최신 목록에서 고친다 (연달아 눌러도 누락이 없다) */
  update(change: (items: SessionItem[]) => SessionItem[]): Promise<void>
  /** 저장이 끝난 뒤의 최신 목록 */
  read(): Promise<SessionItem[]>
}

export const sessionStore = (s: Session): ItemsStore => ({
  key: s.id,
  items: s.items,
  update: change => updateSession(s.id, latest => ({ ...latest, items: normalizeSupersets(change(latest.items)) })),
  read: async () => (await getSession(s.id))?.items ?? s.items,
})

export const planStore = (date: string, items: SessionItem[]): ItemsStore => ({
  key: `plan:${date}`,
  items,
  update: change => updatePlan(date, p => ({ ...p, items: normalizeSupersets(change(p.items)) })),
  read: async () => (await getPlan(date))?.items ?? [],
})
