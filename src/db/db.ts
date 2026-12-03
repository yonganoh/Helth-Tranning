import Dexie, { type EntityTable } from 'dexie'
import type { BodyEntry, BodyMetric, Exercise, Meal, MyFood, Plan, Routine, Session, Stretch } from '@/domain/types'

export interface KeyValue {
  key: string
  value: unknown
}

export class AppDb extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>
  sessions!: EntityTable<Session, 'id'>
  stretches!: EntityTable<Stretch, 'id'>
  bodyMetrics!: EntityTable<BodyMetric, 'id'>
  bodyEntries!: EntityTable<BodyEntry, 'id'>
  meals!: EntityTable<Meal, 'id'>
  myFoods!: EntityTable<MyFood, 'id'>
  plans!: EntityTable<Plan, 'date'>
  routines!: EntityTable<Routine, 'id'>
  kv!: EntityTable<KeyValue, 'key'>

  constructor() {
    super('workout-log')
    this.version(1).stores({
      exercises: 'id, part',
      sessions: 'id, date, startedAt',
      kv: 'key',
    })
    this.version(2).stores({
      stretches: 'id, part',
    })
    this.version(3).stores({
      bodyMetrics: 'id',
      bodyEntries: 'id, metricId, date',
    })
    this.version(4).stores({
      meals: 'id, date',
      myFoods: 'id',
    })
    this.version(5).stores({
      plans: 'date',
    })
    this.version(6).stores({
      routines: 'id, part',
    })
  }
}

export const db = new AppDb()
