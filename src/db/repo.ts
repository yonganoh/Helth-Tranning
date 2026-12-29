import seed from '@/data/exercises.json'
import stretchSeed from '@/data/stretches.json'
import { similarExercise } from '@/domain/exerciseMatch'
import { dateKey, daysBetween } from '@/domain/date'
import { DEFAULT_SETTINGS } from '@/domain/parts'
import { completedItems, initialSets, routineMemosOf, routineSetsOf, templateSets, workingItems } from '@/domain/session'
import { applySupersetGroups, normalizeSupersets, supersetGroupsOf } from '@/domain/superset'
import { assess } from '@/domain/condition'
import { conditionOn } from './condition'
import { applyRangeUp, rangeProgress } from '@/domain/progression'
import type {
  BodyEntry, BodyMetric, Exercise, PartId, Plan, RecordMode, Routine, Session, SessionItem, SetEntry, Settings, Stretch, StretchWhen,
} from '@/domain/types'
import { db } from './db'

const LOGGABLE: RecordMode[] = ['weight_reps', 'assist_reps', 'reps', 'time', 'time_distance']

type SeedRow = Pick<
  Exercise,
  'id' | 'name' | 'nameEn' | 'part' | 'mode' | 'featured' | 'primaryMuscles' | 'secondaryMuscles' | 'images'
>

const DEFAULT_BODY_METRICS: BodyMetric[] = [
  { id: 'weight', name: '몸무게', unit: 'kg', order: 0, hidden: false },
  { id: 'muscle', name: '골격근량', unit: 'kg', order: 1, hidden: false },
  { id: 'fat', name: '체지방률', unit: '%', order: 2, hidden: false },
]

/** 오픈소스 데이터에 없는 유산소 종목 */
const CARDIO: SeedRow[] = [
  ['cardio-treadmill', '러닝머신', 'Treadmill'],
  ['cardio-cycle', '사이클', 'Stationary Bike'],
  ['cardio-stepmill', '스텝밀', 'Stair Climber'],
  ['cardio-outdoor-run', '야외 러닝', 'Outdoor Run'],
].map(([id, name, nameEn]) => ({
  id, name, nameEn, part: 'cardio', mode: 'time_distance', featured: true, primaryMuscles: [], secondaryMuscles: [], images: [],
}))

/** 오픈소스 데이터에 없는 보조(어시스트) 머신 종목. 사진은 비슷한 동작의 것을 쓴다 */
const ASSIST: SeedRow[] = [
  {
    id: 'assist-pullup', name: '어시스트 풀업', nameEn: 'Assisted Pull-Up', part: 'back', mode: 'assist_reps', featured: true,
    primaryMuscles: ['lats'], secondaryMuscles: ['biceps', 'middle back'], images: ['Pullups/0.jpg', 'Pullups/1.jpg'],
  },
]

const SEED = [...(seed as SeedRow[]), ...CARDIO, ...ASSIST]

type StretchSeedRow = Pick<Stretch, 'id' | 'name' | 'nameEn' | 'part' | 'when' | 'sec' | 'images' | 'order' | 'pinned' | 'kind' | 'reps' | 'cue'> & {
  muscles: string[]
  lifts?: string[]
}
const STRETCH_SEED = (stretchSeed as StretchSeedRow[]).map(s => s as Omit<Stretch, 'custom' | 'hidden' | 'seedName'>)

/** 종목·스트레칭 데이터가 바뀌었는지 가리는 값 */
function seedSignature(): string {
  let h = 5381
  const add = (text: string) => {
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  }
  for (const e of SEED) add(`${e.id}|${e.name}|${e.part}|${e.mode}|${e.featured}|${e.primaryMuscles.length}|${e.images.length}`)
  for (const s of STRETCH_SEED) add(`${s.id}|${s.name}|${s.part}|${s.when}|${s.sec}|${s.order}|${s.pinned}|${(s.muscles ?? []).join(',')}|${s.kind}|${(s.lifts ?? []).join(',')}|${s.reps}|${s.cue}`)
  return `${SEED.length}:${STRETCH_SEED.length}:${h}`
}

/**
 * 종목 데이터를 폰에 넣거나, 데이터가 바뀌었으면 맞춘다.
 * 사용자가 바꾼 것(이름, 쉬는 시간, 즐겨찾기, 숨김, 사용 기록)과 직접 만든 종목은 건드리지 않는다.
 */
export async function ensureSeeded(): Promise<void> {
  // 신체 항목은 처음 한 번만 기본 3개를 넣는다. 그 뒤로는 사용자가 정한 대로 둔다
  // (동시에 두 번 불려도 한 번만 들어가도록 묶어서 확인한다)
  await db.transaction('rw', db.bodyMetrics, async () => {
    if ((await db.bodyMetrics.count()) === 0) await db.bodyMetrics.bulkAdd(DEFAULT_BODY_METRICS)
  })

  const signature = seedSignature()
  if (
    (await db.kv.get('seedSignature'))?.value === signature &&
    (await db.exercises.count()) > 0 &&
    (await db.stretches.count()) > 0
  ) {
    return fillMissingImages()
  }

  await db.transaction('rw', db.exercises, db.stretches, db.kv, async () => {
    const existing = new Map((await db.exercises.toArray()).map(e => [e.id, e]))
    const rows: Exercise[] = SEED.map(e => {
      const old = existing.get(e.id)
      existing.delete(e.id)
      if (!old) {
        return { ...e, seedName: e.name, restSec: null, favorite: false, hidden: false, custom: false, lastUsedAt: null }
      }
      const renamedByUser = old.name !== (old.seedName ?? old.nameEn) && old.name !== e.name
      return { ...old, ...e, name: renamedByUser ? old.name : e.name, seedName: e.name }
    })
    // 직접 만든 종목 등 데이터에 없는 것은 그대로 두고 빠진 칸만 채운다
    for (const old of existing.values()) {
      rows.push({
        ...old,
        primaryMuscles: old.primaryMuscles ?? [], secondaryMuscles: old.secondaryMuscles ?? [],
        images: old.images ?? [], seedName: old.seedName ?? null,
      })
    }
    await db.exercises.bulkPut(rows)

    // 스트레칭: 새 동작은 넣고, 있던 동작은 사용자가 바꾼 것(이름·시간·전후·숨김)을 그대로 둔다
    const had = new Map((await db.stretches.toArray()).map(s => [s.id, s]))
    await db.stretches.bulkPut(
      STRETCH_SEED.map(s => {
        const old = had.get(s.id)
        if (!old) return { ...s, custom: false, hidden: false, seedName: s.name }
        const renamedByUser = old.name !== (old.seedName ?? old.name) && old.name !== s.name
        return {
          ...old, nameEn: s.nameEn, images: s.images, muscles: s.muscles, order: s.order,
          kind: s.kind, lifts: s.lifts, reps: s.reps, cue: s.cue,
          // 이 칸이 생기기 전에 설치된 동작만 데이터의 값을 받는다. 사용자가 끄고 켠 것은 그대로 둔다
          pinned: old.pinned ?? s.pinned,
          name: renamedByUser ? old.name : s.name, seedName: s.name,
        }
      }),
    )
    await db.kv.put({ key: 'seedSignature', value: signature })
  })
  await fillMissingImages()
}

/** 사진을 빌려 온다. 직접 만든 종목은 근육 정보도 같이 받는다 (스트레칭 추천과 근육 그림에 쓴다) */
function borrowFrom(ex: Exercise, source: Exercise): Exercise {
  const muscles = ex.custom ? { primaryMuscles: source.primaryMuscles, secondaryMuscles: source.secondaryMuscles } : {}
  return { ...ex, ...muscles, images: source.images, imageFrom: source.id }
}

/**
 * 사진이 없는 종목(직접 만든 머신 종목 등)에 이름이 가장 비슷한 종목의 사진을 넣는다.
 * 사용자가 고른 종목이 있으면 그것을 따르고, 사진을 빼기로 한 종목('none')은 건드리지 않는다.
 */
export async function fillMissingImages(): Promise<void> {
  await db.transaction('rw', db.exercises, async () => {
    const all = await db.exercises.toArray()
    const empty = all.filter(e => e.images.length === 0 && e.imageFrom !== 'none')
    if (empty.length === 0) return
    const byId = new Map(all.map(e => [e.id, e]))
    for (const ex of empty) {
      const chosen = ex.imageFrom ? byId.get(ex.imageFrom) : undefined
      const source = chosen && chosen.images.length > 0 ? chosen : similarExercise(ex, all)
      if (source) await db.exercises.put(borrowFrom(ex, source))
    }
  })
}

/** 종목 사진을 다른 종목 것으로 바꾼다. null이면 사진을 뺀다 */
export async function setExerciseImageFrom(id: string, sourceId: string | null): Promise<void> {
  await db.transaction('rw', db.exercises, async () => {
    const ex = await db.exercises.get(id)
    if (!ex) return
    const source = sourceId ? await db.exercises.get(sourceId) : undefined
    if (source && source.images.length > 0) return void (await db.exercises.put(borrowFrom(ex, source)))
    const muscles = ex.custom ? { primaryMuscles: [], secondaryMuscles: [] } : {}
    await db.exercises.put({ ...ex, ...muscles, images: [], imageFrom: 'none' })
  })
}

function byUse(a: Exercise, b: Exercise): number {
  if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
  if ((a.lastUsedAt ?? 0) !== (b.lastUsedAt ?? 0)) return (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0)
  if (a.featured !== b.featured) return a.featured ? -1 : 1
  return a.name.localeCompare(b.name, 'ko')
}

const visible = (e: Exercise) => !e.hidden && LOGGABLE.includes(e.mode)

export async function listExercises(part: PartId): Promise<Exercise[]> {
  const rows = await db.exercises.where('part').equals(part).toArray()
  return rows.filter(visible).sort(byUse)
}

/** 이미 읽어 둔 목록에서 이름(한글·영어)으로 거른다. 글자를 칠 때마다 저장소를 다시 읽지 않기 위해 쓴다 */
export function matchExercises(rows: Exercise[], q: string): Exercise[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return []
  return rows
    .filter(e => e.name.toLowerCase().includes(needle) || (e.nameEn ?? '').toLowerCase().includes(needle))
    .slice(0, 50)
}

/** 기록할 수 있고 숨기지 않은 모든 종목, 쓰는 순서대로 */
export async function visibleExercises(): Promise<Exercise[]> {
  return (await db.exercises.toArray()).filter(visible).sort(byUse)
}

export async function searchExercises(q: string): Promise<Exercise[]> {
  if (!q.trim()) return []
  return matchExercises(await visibleExercises(), q)
}

export async function allExercisesMap(): Promise<Map<string, Exercise>> {
  return new Map((await db.exercises.toArray()).map(e => [e.id, e]))
}

export async function addExercise(input: { name: string; part: PartId; mode: RecordMode }): Promise<Exercise> {
  const ex: Exercise = {
    id: `custom-${crypto.randomUUID()}`,
    name: input.name.trim(), nameEn: null, part: input.part, mode: input.mode,
    restSec: null, featured: true, favorite: false, hidden: false, custom: true, lastUsedAt: null,
    primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
  }
  await db.exercises.add(ex)
  await fillMissingImages()
  return (await db.exercises.get(ex.id)) ?? ex
}

export async function updateExercise(id: string, patch: Partial<Exercise>): Promise<void> {
  await db.exercises.update(id, patch)
}

export async function getActiveSession(): Promise<Session | undefined> {
  return db.sessions.filter(s => s.endedAt === null).first()
}

export async function getSession(id: string): Promise<Session | undefined> {
  return db.sessions.get(id)
}

export async function startSession(now: number): Promise<Session> {
  const active = await getActiveSession()
  if (active) return active
  const s: Session = {
    id: crypto.randomUUID(), date: dateKey(now), startedAt: now, endedAt: null,
    items: [], memo: '', stretchPre: [], stretchPost: [],
  }
  await db.sessions.add(s)
  return s
}

/** sets: 루틴에 저장해 둔 세트. 없으면 지난 기록으로 채운다 */
export async function addItem(sessionId: string, exerciseId: string, sets?: SetEntry[], memo?: string): Promise<Session> {
  const [s, ex] = await Promise.all([db.sessions.get(sessionId), db.exercises.get(exerciseId)])
  if (!s || !ex) throw new Error('운동 또는 종목을 찾을 수 없습니다')
  const last = await lastItemFor(exerciseId)
  // 메모를 정해 주지 않으면(하나씩 더할 때) 지난번에 적은 메모가 따라온다. 루틴은 루틴의 메모만 쓴다
  const item: SessionItem = { exerciseId, sets: sets?.length ? templateSets(sets) : initialSets(ex, last), memo: memo ?? last?.memo ?? '' }
  // 지난 운동에서 메인이었던 근력 종목을 고르면 메인이 된다. 처음 하는 종목·웜업 종목은 메인이 되지 않는다
  // 운동법은 그 종목에서 지난번에 쓴 것, 없으면 기본값. 지난 날짜의 끝난 운동에 더하는 종목은 메인으로 삼지 않는다
  if (s.endedAt === null && canBeMain(ex) && !s.items.some(it => it.main) && (await wasMainLastTime(exerciseId))) {
    Object.assign(item, { main: true, method: methodFor(ex) })
  }
  if (!sets?.length && !item.main) await progressByRange(item, ex, s.date)
  s.items.push(item)
  await db.sessions.put(s)
  await db.exercises.update(exerciseId, { lastUsedAt: Date.now() })
  return s
}

/**
 * 횟수 범위를 정한 종목: 지난번 모든 세트가 최대 횟수를 채웠으면 무게를 한 단계 올려 최소 횟수로 깐다.
 * 메인 종목은 운동법이 무게를 정하므로 쓰지 않는다
 */
async function progressByRange(item: SessionItem, ex: Exercise, date: string): Promise<void> {
  if (!ex.repRange || ex.mode !== 'weight_reps') return
  const last = await lastItemFor(ex.id)
  if (!last) return
  const step = ex.methodConfig?.step ?? (await getSettings()).weightStep
  const p = rangeProgress(last.sets, ex.repRange, step)
  if (p?.kind !== 'up') return
  // 그날 아침 컨디션이 낮으면 올리지 않고 알려만 준다 (카드에서 「그래도 올리기」)
  const c = await conditionOn(date)
  if (c && assess(c).holdProgress) {
    item.progressed = { from: p.from, to: p.to, held: true }
    return
  }
  item.sets = applyRangeUp(item.sets, ex.repRange, step)
  item.progressed = { from: p.from, to: p.to }
}

const canBeMain = (ex: Exercise) => ex.mode === 'weight_reps' || ex.mode === 'reps'

/** 그 종목을 가장 최근에 한 끝난 운동에서 메인이었는가 */
async function wasMainLastTime(exerciseId: string): Promise<boolean> {
  const rows = (await db.sessions.orderBy('startedAt').reverse().toArray()).filter(s => s.endedAt !== null)
  for (const s of rows) {
    const it = s.items.find(x => x.exerciseId === exerciseId)
    if (it) return Boolean(it.main)
  }
  return false
}
const methodFor = (ex: Exercise) => ex.method ?? (ex.mode === 'weight_reps' ? 'top_backoff' : 'straight')

/** index번 종목을 메인으로 삼은 목록. 메인은 하나뿐이고 근력 종목만 메인이 될 수 있다 */
export function withMain(items: SessionItem[], index: number | null, exercises: Map<string, Exercise>): SessionItem[] {
  return items.map((it, i) => {
    const ex = exercises.get(it.exerciseId)
    if (i !== index || !ex || !canBeMain(ex)) return { ...it, main: false }
    return { ...it, main: true, method: it.method ?? methodFor(ex) }
  })
}

/** 그 종목을 그날의 메인으로 바꾼다. 메인은 하나뿐이다 */
export async function setMainItem(sessionId: string, index: number | null): Promise<void> {
  const exercises = await allExercisesMap()
  await updateSession(sessionId, s => ({ ...s, items: withMain(s.items, index, exercises) }))
}

// ── 운동 계획 ───────────────────────────────────────────────────────

export async function getPlan(date: string): Promise<Plan | undefined> {
  const p = await db.plans.get(date)
  return p && p.items.length > 0 ? p : undefined
}

export async function plansBetween(fromKey: string, toKey: string): Promise<Plan[]> {
  const rows = await db.plans.where('date').between(fromKey, toKey, true, true).toArray()
  return rows.filter(p => p.items.length > 0).sort((a, b) => a.date.localeCompare(b.date))
}

/** 계획을 고친다. 없으면 빈 계획에서 시작하고, 종목이 하나도 안 남으면 지운다 */
export async function updatePlan(date: string, change: (p: Plan) => Plan): Promise<void> {
  await db.transaction('rw', db.plans, async () => {
    const next = change((await db.plans.get(date)) ?? { date, items: [] })
    if (next.items.length === 0) await db.plans.delete(date)
    else await db.plans.put({ ...next, date })
  })
}

export async function deletePlan(date: string): Promise<void> {
  await db.plans.delete(date)
}

/** 계획에 종목을 더한다. 지난번 값이 깔리고, 계획에 메인이 없으면 첫 근력 종목이 메인이 된다 */
export async function addPlanItem(date: string, exerciseId: string, sets?: SetEntry[], memo?: string): Promise<Plan> {
  const ex = await db.exercises.get(exerciseId)
  if (!ex) throw new Error('종목을 찾을 수 없습니다')
  const last = await lastItemFor(exerciseId)
  // 메모를 정해 주지 않으면(하나씩 더할 때) 지난번에 적은 메모가 따라온다. 루틴은 루틴의 메모만 쓴다
  const item: SessionItem = { exerciseId, sets: sets?.length ? templateSets(sets) : initialSets(ex, last), memo: memo ?? last?.memo ?? '' }
  const wasMain = canBeMain(ex) && (await wasMainLastTime(exerciseId))
  if (!sets?.length && !wasMain) await progressByRange(item, ex, date)
  let out: Plan = { date, items: [] }
  await updatePlan(date, p => {
    if (wasMain && !p.items.some(it => it.main)) Object.assign(item, { main: true, method: methodFor(ex) })
    out = { ...p, items: [...p.items, item] }
    return out
  })
  return out
}

/** 그 날 계획 중 아직 그 날 운동(진행 중·끝낸 것)에 없는 종목. 같은 종목을 손으로 더했어도 한 것으로 친다 */
/** 그날 운동(진행 중 포함)에 들어간 종목. 계획 종목을 "불러옴"으로 볼지 정할 때 쓴다 */
export async function exercisesInSessionsOn(date: string): Promise<Set<string>> {
  // 끝났는데 완료 세트가 하나도 없는 운동(옮기기만 하고 체크하지 않은 것 등)은 없는 것으로 친다. 진행 중인 운동은 센다
  const rows = (await db.sessions.where('date').equals(date).toArray()).filter(s => s.endedAt === null || workingItems(s).length > 0)
  return new Set(rows.flatMap(s => s.items.map(it => it.exerciseId)))
}

export async function planItemsLeft(date: string): Promise<SessionItem[]> {
  const plan = await getPlan(date)
  if (!plan) return []
  const done = await exercisesInSessionsOn(date)
  return plan.items.filter(it => !done.has(it.exerciseId))
}

/** 계획한 종목을 운동 뒤에 붙인다. 계획과 따로 복사하므로 나중에 계획을 고쳐도 운동은 그대로다 */
export async function loadPlanItems(sessionId: string, items: SessionItem[]): Promise<void> {
  await updateSession(sessionId, s => {
    let hasMain = s.items.some(it => it.main)
    const added = items.map(it => {
      const copy: SessionItem = { ...it, sets: it.sets.map(x => ({ ...x, done: false })) }
      if (copy.main && hasMain) copy.main = false
      if (copy.main) hasMain = true
      return copy
    })
    return { ...s, items: [...s.items, ...added] }
  })
}

/** 끝낸 운동의 완료 세트를 계획으로 옮긴다. 'replace'는 그 날 계획을 바꾸고 'append'는 뒤에 더한다 */
export async function copySessionToPlan(sessionId: string, date: string, how: 'replace' | 'append'): Promise<void> {
  const s = await db.sessions.get(sessionId)
  if (!s) throw new Error('운동을 찾을 수 없습니다')
  const items = completedItems(s).map(({ progressed: _p, ...it }) => ({
    ...it,
    // 못 채운 세트는 계획했던 횟수로 옮긴다. 그날의 RIR과 증량 안내는 계획에 남기지 않는다
    sets: it.sets.map(({ auto: _auto, target, failed: _f, rir: _r, ...x }) => ({ ...x, reps: target ?? x.reps, done: false })),
  }))
  await updatePlan(date, p => {
    if (how === 'replace') return { ...p, items }
    // 이미 메인이 있으면 더하는 종목은 메인이 아니다
    const hasMain = p.items.some(it => it.main)
    return { ...p, items: [...p.items, ...items.map(it => (hasMain ? { ...it, main: false } : it))] }
  })
}

/** 끝낸 운동을 다른 날(오늘까지)로 복사하거나 이동한다. 시작 시각은 그 날의 같은 시각, 운동 시간은 그대로 */
export async function transferSessions(ids: string[], to: string, how: 'copy' | 'move', now: number): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    for (const id of ids) {
      const s = await db.sessions.get(id)
      if (!s || s.endedAt === null) continue
      const at = new Date(s.startedAt)
      at.setDate(at.getDate() + daysBetween(s.date, to))
      const length = s.endedAt - s.startedAt
      // 오늘로 옮길 때 아직 오지 않은 시각이 되지 않게 한다
      const startedAt = Math.min(at.getTime(), now - length)
      const next = { ...structuredClone(s), date: to, startedAt, endedAt: startedAt + length }
      await db.sessions.put(how === 'copy' ? { ...next, id: crypto.randomUUID() } : next)
    }
  })
}

/** 계획 종목을 다른 날 계획 뒤에 더한다. 이동이면 원래 날에서는 그 종목을 뺀다 */
export async function transferPlan(from: string, to: string, items: SessionItem[], how: 'copy' | 'move'): Promise<void> {
  if (from === to || items.length === 0) return
  const ids = new Set(items.map(it => it.exerciseId))
  await db.transaction('rw', db.plans, async () => {
    await updatePlan(to, p => {
      const hasMain = p.items.some(it => it.main)
      return { ...p, items: [...p.items, ...structuredClone(items).map(it => (hasMain ? { ...it, main: false } : it))] }
    })
    if (how === 'move') await updatePlan(from, p => ({ ...p, items: p.items.filter(it => !ids.has(it.exerciseId)) }))
  })
}

/** 종목을 한 칸 위(-1)나 아래(1)로 옮긴다 */
export async function moveItem(sessionId: string, index: number, dir: 1 | -1): Promise<void> {
  await updateSession(sessionId, s => {
    const to = index + dir
    if (to < 0 || to >= s.items.length) return s
    const items = [...s.items]
    ;[items[index], items[to]] = [items[to], items[index]]
    return { ...s, items: normalizeSupersets(items) }
  })
}

/** 종목 목록 안에서 한 칸 옮긴다 (계획에도 쓴다) */
export async function moveItemIn(store: { update(change: (items: SessionItem[]) => SessionItem[]): Promise<void> }, index: number, dir: 1 | -1): Promise<void> {
  await store.update(items => {
    const to = index + dir
    if (to < 0 || to >= items.length) return items
    const next = [...items]
    ;[next[index], next[to]] = [next[to], next[index]]
    return normalizeSupersets(next)
  })
}

/** 종목을 from 자리에서 to 자리로 옮긴다 (길게 눌러 끌기) */
export async function moveItemTo(store: { update(change: (items: SessionItem[]) => SessionItem[]): Promise<void> }, from: number, to: number): Promise<void> {
  if (from === to) return
  await store.update(items => {
    if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items
    const next = [...items]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    return normalizeSupersets(next)
  })
}

/** 그날 운동에서 종목 하나를 지운다 */
export async function removeItem(sessionId: string, index: number): Promise<void> {
  await updateSession(sessionId, s => ({ ...s, items: normalizeSupersets(s.items.filter((_, i) => i !== index)) }))
}

/** 추천에 쓸 그 종목의 끝낸 기록. 최근 것부터 n번까지 */
export async function recentItemsFor(exerciseId: string, n: number): Promise<SessionItem[]> {
  const rows = await db.sessions.orderBy('startedAt').reverse().toArray()
  const out: SessionItem[] = []
  for (const s of rows) {
    if (s.endedAt === null) continue
    // 한 번의 운동에서 같은 종목을 두 번 했어도 하나로 센다
    const hit = workingItems(s).find(it => it.exerciseId === exerciseId)
    if (hit) out.push(hit)
    if (out.length >= n) break
  }
  return out
}

/** 그 종목을 한 최근 n번의 끝낸 운동에서 세트와 날짜 (RM 표의 기준 세트를 고를 때) */
export async function recentSetsFor(exerciseId: string, n = 10): Promise<{ set: SetEntry; date: string }[]> {
  const rows = await db.sessions.orderBy('startedAt').reverse().toArray()
  const out: { set: SetEntry; date: string }[] = []
  let count = 0
  for (const s of rows) {
    if (s.endedAt === null) continue
    const items = workingItems(s).filter(it => it.exerciseId === exerciseId)
    if (items.length === 0) continue
    for (const it of items) for (const set of it.sets) out.push({ set, date: s.date })
    if (++count >= n) break
  }
  return out
}

/**
 * 그 종목을 한 최근 n번의 끝낸 운동에서 불러올 세트(완료한 것만, 워밍업 포함). 못 채운 세트는 계획했던 횟수로.
 * 그날 한 무게 그대로 쓰도록 백오프의 자동 계산 표시는 지운다
 */
export async function recentSetListsFor(exerciseId: string, n = 5): Promise<{ date: string; sets: SetEntry[] }[]> {
  const rows = await db.sessions.orderBy('startedAt').reverse().toArray()
  const out: { date: string; sets: SetEntry[] }[] = []
  for (const s of rows) {
    if (s.endedAt === null || !workingItems(s).some(it => it.exerciseId === exerciseId)) continue
    const sets = completedItems(s).filter(it => it.exerciseId === exerciseId).flatMap(it => it.sets)
    out.push({ date: s.date, sets: templateSets(sets).map(({ auto: _auto, ...x }) => x) })
    if (out.length >= n) break
  }
  return out
}

export async function saveSession(s: Session): Promise<void> {
  await db.sessions.put(s)
}

export async function finishSession(id: string, now: number): Promise<'saved' | 'discarded'> {
  const s = await db.sessions.get(id)
  if (!s) return 'discarded'
  const items = completedItems(s)
  // 워밍업만 하고 끝낸 운동은 기록으로 치지 않는다
  if (workingItems(s).length === 0) {
    await db.sessions.delete(id)
    return 'discarded'
  }
  await db.sessions.put({ ...s, items, endedAt: s.endedAt ?? now })
  // 지금 막 끝낸 운동만 루틴을 새로 고친다. 지난 운동을 고쳐 저장할 때는 건드리지 않는다
  if (s.endedAt === null && s.routineSources) await refreshRoutines(s.routineSources, items)
  return 'saved'
}

/** 루틴에서 불러온 종목의 세트(무게·횟수·휴식)와 메모를 그 루틴에만 다시 저장한다. 안 한 종목, 다른 루틴, 루틴의 종목 구성은 그대로 */
async function refreshRoutines(sources: Record<string, string>, items: SessionItem[]): Promise<void> {
  const done = routineSetsOf(items)
  const doneMemos = routineMemosOf(items)
  await db.transaction('rw', db.routines, async () => {
    for (const routineId of new Set(Object.values(sources))) {
      const r = await db.routines.get(routineId)
      if (!r) continue
      const sets = { ...(r.sets ?? {}) }
      const memos = { ...(r.memos ?? {}) }
      let changed = false
      for (const exId of r.exerciseIds) {
        if (sources[exId] !== routineId || !done[exId]) continue
        sets[exId] = done[exId]
        // 메모도 마지막으로 적은 것을 따른다. 지웠으면 루틴에서도 지운다
        if (doneMemos[exId]) memos[exId] = doneMemos[exId]
        else delete memos[exId]
        changed = true
      }
      if (changed) await db.routines.update(routineId, { sets, memos })
    }
  })
}

export async function deleteSession(id: string): Promise<void> {
  await db.sessions.delete(id)
}

/** 끝났고 완료한 세트가 하나라도 있는 운동 */
const isRecorded = (s: Session) => s.endedAt !== null && workingItems(s).length > 0

export async function sessionsOn(date: string): Promise<Session[]> {
  const rows = await db.sessions.where('date').equals(date).sortBy('startedAt')
  return rows.filter(isRecorded)
}

export async function sessionsBetween(fromKey: string, toKey: string): Promise<Session[]> {
  const rows = await db.sessions.where('date').between(fromKey, toKey, true, true).sortBy('startedAt')
  return rows.filter(isRecorded)
}

export async function lastItemFor(exerciseId: string): Promise<SessionItem | undefined> {
  const rows = await db.sessions.orderBy('startedAt').reverse().toArray()
  for (const s of rows) {
    if (s.endedAt === null) continue
    const hit = workingItems(s).find(it => it.exerciseId === exerciseId)
    if (hit) return hit
  }
  return undefined
}

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings')
  const saved = (row?.value ?? {}) as Partial<Settings>
  return {
    ...DEFAULT_SETTINGS, ...saved,
    partNames: { ...DEFAULT_SETTINGS.partNames, ...saved.partNames },
    partColors: { ...DEFAULT_SETTINGS.partColors, ...saved.partColors },
  }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  await db.kv.put({ key: 'settings', value: next })
  return next
}

/** 종목마다 가장 최근에 끝낸 기록 */
export async function lastItemsMap(): Promise<Map<string, SessionItem>> {
  const rows = await db.sessions.orderBy('startedAt').reverse().toArray()
  const out = new Map<string, SessionItem>()
  for (const s of rows) {
    if (s.endedAt === null) continue
    for (const it of workingItems(s)) if (!out.has(it.exerciseId)) out.set(it.exerciseId, it)
  }
  return out
}

export async function allFinishedSessions(): Promise<Session[]> {
  return (await db.sessions.orderBy('startedAt').toArray()).filter(s => s.endedAt !== null)
}

/** 지난 날짜에 기록을 추가할 때 쓴다. 그 날짜 정오에 끝난 운동으로 만들어 운동 시간은 0분이다 */
export async function createSessionOn(date: string): Promise<Session> {
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(y, m - 1, d, 12).getTime()
  const s: Session = {
    id: crypto.randomUUID(), date, startedAt: at, endedAt: at, items: [], memo: '', stretchPre: [], stretchPost: [],
  }
  await db.sessions.add(s)
  return s
}

/** 설정의 종목 관리 목록: 숨긴 종목도 포함한다. 검색어가 없으면 자주 쓰는·직접 만든·써 본·숨긴 종목만 */
export async function manageExercises(q: string): Promise<Exercise[]> {
  const needle = q.trim().toLowerCase()
  const rows = await db.exercises
    .filter(e => {
      if (!LOGGABLE.includes(e.mode)) return false
      if (needle) return e.name.toLowerCase().includes(needle) || (e.nameEn ?? '').toLowerCase().includes(needle)
      return e.featured || e.custom || e.favorite || e.hidden || e.lastUsedAt !== null
    })
    .toArray()
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'ko')).slice(0, 200)
}

/** 저장된 최신 값을 읽어 고친다. 연달아 눌러도 앞선 변경을 덮어쓰지 않는다 */
export async function updateSession(id: string, change: (s: Session) => Session): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(id)
    if (s) await db.sessions.put(change(s))
  })
}

export async function allStretches(): Promise<Stretch[]> {
  return (await db.stretches.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

export async function updateStretch(id: string, patch: Partial<Stretch>): Promise<void> {
  await db.stretches.update(id, patch)
}

export async function addStretch(input: { name: string; part: PartId; when: StretchWhen }): Promise<Stretch> {
  const s: Stretch = {
    id: `custom-${crypto.randomUUID()}`, name: input.name.trim(), nameEn: null, part: input.part, when: input.when,
    sec: 30, images: [], order: 0, pinned: false, custom: true, hidden: false, seedName: null,
  }
  await db.stretches.add(s)
  return s
}

export async function listBodyMetrics(): Promise<BodyMetric[]> {
  return (await db.bodyMetrics.toArray()).sort((a, b) => a.order - b.order)
}

export async function addBodyMetric(input: { name: string; unit: string }): Promise<BodyMetric> {
  const order = Math.max(-1, ...(await db.bodyMetrics.toArray()).map(m => m.order)) + 1
  const m: BodyMetric = { id: `custom-${crypto.randomUUID()}`, name: input.name.trim(), unit: input.unit.trim(), order, hidden: false }
  await db.bodyMetrics.add(m)
  return m
}

export async function updateBodyMetric(id: string, patch: Partial<BodyMetric>): Promise<void> {
  await db.bodyMetrics.update(id, patch)
}

/** 날짜 오름차순 */
export async function allBodyEntries(): Promise<BodyEntry[]> {
  return db.bodyEntries.orderBy('date').toArray()
}

/** 그날 그 항목의 값을 적는다(이미 있으면 바꾼다). null이면 지운다 */
export async function setBodyEntry(metricId: string, date: string, value: number | null): Promise<void> {
  const id = `${metricId}|${date}`
  if (value === null) await db.bodyEntries.delete(id)
  else await db.bodyEntries.put({ id, metricId, date, value })
}

/** 그 부위의 루틴, 이름 순 */
export async function routinesFor(part: PartId): Promise<Routine[]> {
  return (await db.routines.where('part').equals(part).toArray()).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
}

export async function allRoutines(): Promise<Routine[]> {
  return (await db.routines.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
}

/** 같은 종목은 한 번만. 이름과 종목이 비면 만들지 않는다 */
export async function addRoutine(input: Omit<Routine, 'id'>): Promise<Routine> {
  const name = input.name.trim()
  const exerciseIds = [...new Set(input.exerciseIds)]
  if (!name || exerciseIds.length === 0) throw new Error('루틴 이름과 종목이 필요합니다')
  const r: Routine = { id: crypto.randomUUID(), part: input.part, name, exerciseIds }
  if (input.sets) r.sets = pickSets(input.sets, exerciseIds)
  if (input.memos) r.memos = pickMemos(input.memos, exerciseIds)
  if (input.supersets?.length) r.supersets = input.supersets
  await db.routines.add(r)
  return r
}

const pickSets = (sets: Record<string, SetEntry[]>, ids: string[]) =>
  Object.fromEntries(ids.filter(id => sets[id]?.length).map(id => [id, templateSets(sets[id])]))

const pickMemos = (memos: Record<string, string>, ids: string[]) =>
  Object.fromEntries(ids.filter(id => memos[id]?.trim()).map(id => [id, memos[id].trim()]))

/** 루틴의 종목(과 세트·메모)을 지금 목록으로 바꾼다. 이름과 부위는 그대로 */
export async function overwriteRoutine(
  id: string, exerciseIds: string[], sets?: Record<string, SetEntry[]>, memos?: Record<string, string>, supersets?: string[][],
): Promise<void> {
  const ids = [...new Set(exerciseIds)]
  if (ids.length === 0) throw new Error('덮어쓸 종목이 없습니다')
  await db.routines.update(id, { exerciseIds: ids, sets: sets ? pickSets(sets, ids) : undefined, memos: memos ? pickMemos(memos, ids) : undefined, supersets: supersets?.length ? supersets : undefined })
}

export async function renameRoutine(id: string, name: string): Promise<void> {
  const next = name.trim()
  if (next) await db.routines.update(id, { name: next })
}

/** 루틴 안에서 종목 순서를 바꾼다. 붙어 있지 않게 된 슈퍼세트 묶음은 풀린다 */
export async function moveRoutineExercise(id: string, from: number, to: number): Promise<void> {
  await db.transaction('rw', db.routines, async () => {
    const r = await db.routines.get(id)
    if (!r || from === to || from < 0 || to < 0 || from >= r.exerciseIds.length || to >= r.exerciseIds.length) return
    const ids = [...r.exerciseIds]
    const [moved] = ids.splice(from, 1)
    ids.splice(to, 0, moved)
    const items = applySupersetGroups(ids.map(exerciseId => ({ exerciseId, sets: [], memo: '' })), r.supersets)
    const groups = supersetGroupsOf(normalizeSupersets(items))
    await db.routines.update(id, { exerciseIds: ids, supersets: groups.length ? groups : undefined })
  })
}

export async function deleteRoutine(id: string): Promise<void> {
  await db.routines.delete(id)
}

/** "가슴 루틴 n": 그 부위에 이미 있는 가장 큰 번호 다음 */
export async function nextRoutineName(part: PartId, partName: string): Promise<string> {
  const prefix = `${partName} 루틴 `
  const used = (await db.routines.where('part').equals(part).toArray())
    .map(r => (r.name.startsWith(prefix) ? Number(r.name.slice(prefix.length)) : 0))
    .filter(n => Number.isInteger(n))
  return `${prefix}${Math.max(0, ...used) + 1}`
}

/** 지워졌거나 숨긴 종목은 루틴에서 불러오지 않는다 */
const usable = async (id: string) => {
  const ex = await db.exercises.get(id)
  return Boolean(ex && !ex.hidden)
}

/** 루틴에서 실제로 불러올 수 있는 종목 수 */
export async function usableCount(routine: Routine): Promise<number> {
  let n = 0
  for (const id of routine.exerciseIds) if (await usable(id)) n++
  return n
}

/** 루틴 종목을 순서대로 운동에 더한다. 이미 있는 종목과 지워진 종목은 건너뛴다 */
export async function addRoutineToSession(sessionId: string, routine: Routine): Promise<Session | undefined> {
  let s = await db.sessions.get(sessionId)
  for (const id of routine.exerciseIds) {
    if (!s || s.items.some(it => it.exerciseId === id) || !(await usable(id))) continue
    s = await addItem(sessionId, id, routine.sets?.[id], routine.memos?.[id] ?? '')
    // 이 루틴에서 온 종목만 기록해 둔다. 다른 루틴이 이미 불러온 종목은 그 루틴 것이다
    await updateSession(sessionId, x => ({ ...x, routineSources: { ...x.routineSources, [id]: routine.id } }))
    s = await db.sessions.get(sessionId)
  }
  if (s && routine.supersets?.length) {
    await updateSession(sessionId, x => ({ ...x, items: applySupersetGroups(x.items, routine.supersets) }))
    s = await db.sessions.get(sessionId)
  }
  return s
}

/** 루틴 종목을 그 날 계획에 더한다. 이미 있는 종목과 지워진 종목은 건너뛴다 */
export async function addRoutineToPlan(date: string, routine: Routine): Promise<Plan | undefined> {
  let p = await getPlan(date)
  for (const id of routine.exerciseIds) {
    if (p?.items.some(it => it.exerciseId === id) || !(await usable(id))) continue
    p = await addPlanItem(date, id, routine.sets?.[id], routine.memos?.[id] ?? '')
  }
  if (p && routine.supersets?.length) {
    let out = p
    await updatePlan(date, x => (out = { ...x, items: applySupersetGroups(x.items, routine.supersets) }))
    p = out
  }
  return p
}

/** 그 부위를 한 가장 최근 끝난 운동에서, 그 부위 종목만 (메인 표시 포함). 없으면 빈 목록 */
export async function lastItemsOfPart(part: PartId): Promise<SessionItem[]> {
  const parts = new Map((await db.exercises.toArray()).map(e => [e.id, e.part]))
  const sessions = (await db.sessions.orderBy('startedAt').reverse().toArray()).filter(s => s.endedAt !== null)
  for (const s of sessions) {
    const items = s.items.filter(it => parts.get(it.exerciseId) === part && it.sets.some(x => x.done))
    if (items.length > 0) return items
  }
  return []
}
