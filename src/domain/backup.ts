import { templateSets } from './session'
import { cleanVideoUrl } from './video'
import type { Condition } from './condition'
import type { BodyEntry, BodyMetric, Exercise, Meal, MyFood, Plan, Routine, Session, SessionItem, Settings, Stretch } from './types'

export const BACKUP_APP = 'workout-log'
export const BACKUP_VERSION = 1

/** 백업 파일의 모양. 파일로 내보낼 때와 드라이브에 올릴 때 같은 형식을 쓴다 */
export interface BackupFile {
  app: typeof BACKUP_APP
  version: number
  exportedAt: number
  data: {
    exercises: Exercise[]
    sessions: Session[]
    stretches: Stretch[]
    bodyMetrics: BodyMetric[]
    bodyEntries: BodyEntry[]
    settings: Settings | null
    /** 식단. 식단 탭이 생기기 전의 백업에는 없다 */
    meals?: Meal[]
    myFoods?: MyFood[]
    /** 운동 계획. 예전 백업에는 없다 */
    plans?: Plan[]
    /** 부위별 루틴. 예전 백업에는 없다 */
    routines?: Routine[]
    /** 식단 목표와 즐겨찾기·지난번 양 */
    diet?: { target: unknown; prefs: unknown } | null
    /** 아침 컨디션 (가민 값). 예전 백업에는 없다 */
    conditions?: Condition[]
  }
}

export function backupFileName(now: number): string {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `운동기록-백업-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

const NOT_BACKUP = '백업 파일이 아닙니다. 이 앱에서 내보낸 .json 파일을 골라 주세요.'
const TOO_NEW = '이 백업은 더 새 버전의 앱에서 만든 것입니다. 앱을 새로 고친 뒤 다시 해 보세요.'
const BROKEN = '백업 파일의 내용이 손상되었습니다. 다른 백업 파일로 해 보세요.'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isDateKey = (v: unknown) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v)

const PARTS = ['chest', 'back', 'shoulder', 'arm', 'core', 'leg', 'cardio']
const MODES = ['weight_reps', 'assist_reps', 'reps', 'time', 'time_distance']
const WHENS = ['pre', 'post', 'both']
const KINDS = ['warmup', 'top', 'backoff', 'drop', 'rest_pause']

type Row = Record<string, unknown>
/** 목록이고, 줄마다 id가 있고, 줄마다 check를 통과하는가 */
const rows = (v: unknown, check: (r: Row) => boolean): boolean =>
  Array.isArray(v) && v.every(r => isRecord(r) && isText(r.id) && check(r))

const itemsOk = (items: unknown) =>
  Array.isArray(items) && items.every(it => isRecord(it) && isText(it.exerciseId) && Array.isArray(it.sets) && it.sets.every(isRecord))
const sessionOk = (s: Row) =>
  isDateKey(s.date) && isNum(s.startedAt) && (s.endedAt === null || isNum(s.endedAt)) && itemsOk(s.items)
const planOk = (p: Row) => isDateKey(p.date) && itemsOk(p.items)

const inRange = (v: unknown, max: number) => isNum(v) && v >= 0 && v <= max
// 값이 지나치게 커도(기준량을 잘못 적은 내 음식 등) 숫자이기만 하면 받는다. 이것 하나로 백업 전체를 못 쓰게 되면 안 된다
const NUTRIENT_MAX = 1e7
const nutrientsOk = (n: unknown) =>
  isRecord(n) && inRange(n.kcal, NUTRIENT_MAX) && inRange(n.carb, NUTRIENT_MAX) && inRange(n.prot, NUTRIENT_MAX) && inRange(n.fat, NUTRIENT_MAX)
const itemOk = (it: unknown) =>
  isRecord(it) && isText(it.foodId) && isText(it.name) && isNum(it.amount) && it.amount > 0 && it.amount <= 100_000 && nutrientsOk(it.per100)
const mealOk = (m: Row) =>
  isDateKey(m.date) && isNum(m.at) && (m.name === undefined || isText(m.name)) && Array.isArray(m.items) &&
  m.items.every(itemOk)

export type ReadResult = { ok: true; file: BackupFile } | { ok: false; reason: string }

/**
 * 파일의 글을 읽어 백업인지 확인한다. 받아들일 수 없으면 이유를 돌려준다.
 * 복원은 되돌릴 수 없으므로, 앱이 읽다가 멈출 만한 줄이 하나라도 있으면 받지 않는다.
 */
export function readBackup(text: string): ReadResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, reason: NOT_BACKUP }
  }
  if (!isRecord(parsed) || parsed.app !== BACKUP_APP || typeof parsed.version !== 'number') return { ok: false, reason: NOT_BACKUP }
  if (parsed.version > BACKUP_VERSION) return { ok: false, reason: TOO_NEW }
  const data = parsed.data
  if (!Number.isInteger(parsed.version) || parsed.version < 1 || !isNum(parsed.exportedAt) || !isRecord(data)) {
    return { ok: false, reason: BROKEN }
  }
  const ok =
    rows(data.exercises, e => isText(e.name) && PARTS.includes(e.part as string) && MODES.includes(e.mode as string)) &&
    rows(data.sessions, sessionOk) &&
    rows(data.stretches, s => isText(s.name) && PARTS.includes(s.part as string) && WHENS.includes(s.when as string)) &&
    rows(data.bodyMetrics, m => isText(m.name)) &&
    rows(data.bodyEntries, e => isText(e.metricId) && isDateKey(e.date) && isNum(e.value)) &&
    (data.settings === null || isRecord(data.settings)) &&
    (data.meals === undefined || rows(data.meals, mealOk)) &&
    // 계획은 id 대신 날짜가 열쇠다
    (data.plans === undefined || (Array.isArray(data.plans) && data.plans.every(p => isRecord(p) && planOk(p)))) &&
    (data.routines === undefined ||
      rows(data.routines, r => isText(r.name) && PARTS.includes(r.part as string) && Array.isArray(r.exerciseIds) && r.exerciseIds.every(isText) &&
        (r.sets === undefined || (isRecord(r.sets) && Object.values(r.sets).every(v => Array.isArray(v) && v.every(isRecord)))) &&
        (r.memos === undefined || (isRecord(r.memos) && Object.values(r.memos).every(isText))) &&
        (r.supersets === undefined || (Array.isArray(r.supersets) && r.supersets.every(g => Array.isArray(g) && g.every(isText)))))) &&
    (data.myFoods === undefined ||
      rows(data.myFoods, f => isText(f.name) && nutrientsOk(f) && (f.ingredients == null || (Array.isArray(f.ingredients) && f.ingredients.every(itemOk))))) &&
    (data.diet === undefined || data.diet === null || isRecord(data.diet))
  if (!ok) return { ok: false, reason: BROKEN }
  return { ok: true, file: parsed as unknown as BackupFile }
}

const numOrNull = (v: unknown) => (isNum(v) ? v : null)
const texts = (v: unknown) => (Array.isArray(v) ? v.filter(isText) : [])

const cleanItems = (items: SessionItem[]): SessionItem[] =>
  items.map(it => ({
    ...it,
    memo: isText(it.memo) ? it.memo : '',
    sets: it.sets.map(x => ({
      weight: numOrNull(x.weight), reps: numOrNull(x.reps), sec: numOrNull(x.sec), km: numOrNull(x.km), done: Boolean(x.done),
      ...(KINDS.includes(x.kind as string) ? { kind: x.kind } : {}),
      ...(x.auto === true ? { auto: true } : {}),
      ...(isNum(x.restSec) && x.restSec >= 0 ? { restSec: Math.min(3600, Math.round(x.restSec)) } : {}),
      ...(x.restAuto === 'normal' || x.restAuto === 'big' ? { restAuto: x.restAuto } : {}),
      ...(x.failed === true && isNum(x.target) ? { target: x.target, failed: true } : {}),
      ...(isNum(x.rir) && x.rir >= 0 && x.rir <= 10 ? { rir: Math.round(x.rir) } : {}),
    })),
  }))

/**
 * 복원하기 전에 백업을 다듬는다: 이전 버전 백업에 없는 칸을 기본값으로 채우고, 끝내지 않은 운동은 뺀다.
 * (끝내지 않은 운동을 되살리면 몇 주 뒤에 "이어서 하기"가 되어 운동 시간이 엉뚱하게 길어진다)
 */
export function normalizeBackup(file: BackupFile): BackupFile {
  const d = file.data
  return {
    ...file,
    data: {
      ...d,
      exercises: d.exercises.map(({ videoUrl, restMaxSec, ...e }) => ({
        ...e, ...(isText(videoUrl) && cleanVideoUrl(videoUrl) ? { videoUrl: cleanVideoUrl(videoUrl)! } : {}),
        ...(isNum(restMaxSec) && restMaxSec >= 10 ? { restMaxSec: Math.min(3600, Math.round(restMaxSec)) } : {}),
        nameEn: e.nameEn ?? null, restSec: numOrNull(e.restSec), lastUsedAt: numOrNull(e.lastUsedAt),
        featured: Boolean(e.featured), favorite: Boolean(e.favorite), hidden: Boolean(e.hidden), custom: Boolean(e.custom),
        primaryMuscles: texts(e.primaryMuscles), secondaryMuscles: texts(e.secondaryMuscles), images: texts(e.images),
        seedName: e.seedName ?? null,
      })),
      sessions: d.sessions
        .filter(s => s.endedAt !== null)
        .map(s => ({
          ...s,
          memo: isText(s.memo) ? s.memo : '', stretchPre: texts(s.stretchPre), stretchPost: texts(s.stretchPost),
          items: cleanItems(s.items),
        })),
      stretches: d.stretches.map(s => ({
        ...s,
        nameEn: s.nameEn ?? null, sec: isNum(s.sec) && s.sec > 0 ? s.sec : 30, images: texts(s.images),
        order: isNum(s.order) ? s.order : 999, pinned: Boolean(s.pinned), hidden: Boolean(s.hidden),
        custom: s.custom === undefined ? true : Boolean(s.custom), seedName: s.seedName ?? null,
      })),
      // 계획은 기록이 아니므로 세트를 모두 미완료로, 자동 계산 표시도 지운다
      plans: (d.plans ?? []).map(p => ({
        date: p.date,
        items: cleanItems(p.items).map(it => ({ ...it, sets: it.sets.map(({ auto: _a, ...x }) => ({ ...x, done: false })) })),
      })),
      routines: (d.routines ?? []).filter((r, i, all) => all.findIndex(x => x.id === r.id) === i).map(r => {
        const exerciseIds = [...new Set(r.exerciseIds)]
        const sets = r.sets
          ? Object.fromEntries(exerciseIds.filter(id => r.sets![id]?.length).map(id => [id, templateSets(cleanItems([{ exerciseId: id, sets: r.sets![id], memo: '' }])[0].sets)]))
          : undefined
        const memos = r.memos ? Object.fromEntries(exerciseIds.filter(id => r.memos![id]?.trim()).map(id => [id, r.memos![id].trim()])) : undefined
        const supersets = r.supersets?.map(g => g.filter(id => exerciseIds.includes(id))).filter(g => g.length >= 2)
        return { id: r.id, part: r.part, name: r.name, exerciseIds, ...(sets ? { sets } : {}), ...(memos ? { memos } : {}), ...(supersets?.length ? { supersets } : {}) }
      }),
      meals: (d.meals ?? []).map(m => ({
        ...m, name: m.name ?? '',
        items: m.items.map(it => ({ ...it, unit: it.unit === 'ml' ? 'ml' : 'g', per100: { ...it.per100, sugar: numOrNull(it.per100.sugar), sodium: numOrNull(it.per100.sodium) } })),
      })),
      myFoods: (d.myFoods ?? []).map(f => ({
        ...f, unit: f.unit === 'ml' ? 'ml' : 'g', serving: numOrNull(f.serving), ingredients: Array.isArray(f.ingredients) ? f.ingredients : null,
        sugar: numOrNull(f.sugar), sodium: numOrNull(f.sodium),
      })),
      diet: d.diet ? cleanDiet(d.diet) : null,
      conditions: cleanConditions(d.conditions),
      bodyMetrics: d.bodyMetrics.map((m, i) => ({
        ...m, unit: isText(m.unit) ? m.unit : '', order: isNum(m.order) ? m.order : i, hidden: Boolean(m.hidden),
      })),
    },
  }
}

/** 마지막 백업 뒤 지난 날 수. 백업한 적이 없으면 null */
export function daysSinceBackup(lastAt: number | null, now: number): number | null {
  if (lastAt === null) return null
  return Math.max(0, Math.floor((now - lastAt) / 86_400_000))
}

const HRV_VALUES = ['balanced', 'unbalanced', 'low', 'poor']
const score = (v: unknown) => (isNum(v) && v >= 0 && v <= 100 ? Math.round(v) : null)

/** 컨디션 기록에서 모양이 틀린 줄·칸은 버린다 */
function cleanConditions(v: unknown): Condition[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  return v.filter(isRecord).filter(c => isDateKey(c.date) && !seen.has(c.date as string) && seen.add(c.date as string)).map(c => ({
    date: c.date as string,
    sleep: score(c.sleep), battery: score(c.battery), readiness: score(c.readiness),
    hrv: HRV_VALUES.includes(c.hrv as string) ? (c.hrv as Condition['hrv']) : null,
    feel: Number.isInteger(c.feel) && (c.feel as number) >= 1 && (c.feel as number) <= 5 ? (c.feel as Condition['feel']) : null,
  })).sort((a, b) => a.date.localeCompare(b.date))
}

const SEXES = ['male', 'female']
const GOALS = ['lose', 'keep', 'gain']
const posOrNull = (v: unknown) => (isNum(v) && v > 0 ? v : null)

/** 식단 목표·즐겨찾기에서 모양이 틀린 부분만 버린다 (앱이 읽다가 멈추지 않게) */
function cleanDiet(diet: { target: unknown; prefs: unknown }): { target: unknown; prefs: unknown } {
  const t = isRecord(diet.target) ? diet.target : null
  const p = t && isRecord(t.profile) ? t.profile : null
  const profileOk =
    p && SEXES.includes(p.sex as string) && GOALS.includes(p.goal as string) && isNum(p.age) && isNum(p.height) &&
    (p.weight === null || isNum(p.weight)) && Number.isInteger(p.activity) && (p.activity as number) >= 0 && (p.activity as number) <= 4
  const m = t && isRecord(t.manual) ? t.manual : {}
  const prefs = isRecord(diet.prefs) ? diet.prefs : {}
  const amounts = isRecord(prefs.lastAmount) ? prefs.lastAmount : {}
  return {
    target: t ? { profile: profileOk ? p : null, manual: { kcal: posOrNull(m.kcal), prot: posOrNull(m.prot), carb: posOrNull(m.carb), fat: posOrNull(m.fat) } } : null,
    prefs: {
      favorites: Array.isArray(prefs.favorites) ? prefs.favorites.filter(isText) : [],
      lastAmount: Object.fromEntries(Object.entries(amounts).filter(([, v]) => isNum(v) && v > 0)),
      mealSets: Array.isArray(prefs.mealSets)
        ? prefs.mealSets.filter(m => isRecord(m) && isText(m.id) && isText(m.name) && Array.isArray(m.items) && m.items.every(itemOk))
        : [],
    },
  }
}
