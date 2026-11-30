import Dexie, { type EntityTable } from 'dexie'
import type { Exercise, Session } from '@/domain/types'

export interface KeyValue {
  key: string
  value: unknown
}

export class AppDb extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>
  sessions!: EntityTable<Session, 'id'>
  kv!: EntityTable<KeyValue, 'key'>

  constructor() {
    super('workout-log')
    this.version(1).stores({
      exercises: 'id, part',
      sessions: 'id, date, startedAt',
      kv: 'key',
    })
  }
}

export const db = new AppDb()
