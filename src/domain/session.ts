import { assistedLoad } from './body'
import { dateKey, daysBetween } from './date'
import { PART_IDS } from './parts'
import { MIN_REST_SEC } from './rest'
import type { DaySummary, Exercise, PartId, Session, SessionItem, SetEntry, SetKind } from './types'

const FIRST_TIME_SETS = 3
const FIRST_TIME_REPS = 10

const FIRST_TIME_SEC = 30

function blankSet(mode: Exercise['mode']): SetEntry {
  return {
    weight: mode === 'weight_reps' || mode === 'assist_reps' ? 0 : null,
    reps: mode === 'weight_reps' || mode === 'assist_reps' || mode === 'reps' ? FIRST_TIME_REPS : null,
    sec: mode === 'time' ? FIRST_TIME_SEC : mode === 'time_distance' ? 0 : null,
    km: null,
    done: false,
  }
}

export function initialSets(ex: Exercise, last: SessionItem | undefined): SetEntry[] {
  // 유산소는 매번 시간·거리가 달라서 지난 값을 깔지 않고 빈 한 줄로 시작한다
  if (ex.mode === 'time_distance') return [blankSet(ex.mode)]
  // 지난번에 완료한 세트를 깐다. 워밍업은 빼고, 탑·백오프 같은 세트 종류 표시는 지운다
  const done = last?.sets.filter(s => s.done && s.kind !== 'warmup') ?? []
  // 못 채운 세트는 실제 횟수 대신 계획했던 횟수를 다시 목표로 깐다
  if (done.length > 0) return done.map(({ kind: _kind, target, failed: _f, rir: _r, ...s }) => ({ ...s, reps: target ?? s.reps, done: false }))
  return Array.from({ length: FIRST_TIME_SETS }, () => blankSet(ex.mode))
}

/** 루틴·계획에 저장할 세트: 완료·실패 표시를 지우고(자동 계산 표시는 백오프에만 남긴다), 못 채운 세트는 계획했던 횟수로 */
export function templateSets(sets: SetEntry[]): SetEntry[] {
  return sets.map(({ auto, target, failed: _f, rir: _r, ...x }) => ({ ...x, ...(auto && x.kind === 'backoff' ? { auto } : {}), reps: target ?? x.reps, done: false }))
}

/** 목록의 종목별 세트. 같은 종목이 두 번이면 처음 것 */
export function routineSetsOf(items: SessionItem[]): Record<string, SetEntry[]> {
  const out: Record<string, SetEntry[]> = {}
  for (const it of items) if (!(it.exerciseId in out) && it.sets.length > 0) out[it.exerciseId] = templateSets(it.sets)
  return out
}

/** 목록의 종목별 메모(비어 있지 않은 것만). 같은 종목이 두 번이면 처음 것 */
export function routineMemosOf(items: SessionItem[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const it of items) {
    const memo = (it.memo ?? '').trim()
    if (memo && !(it.exerciseId in out)) out[it.exerciseId] = memo
  }
  return out
}

function toNumber(v: unknown): number {
  // 소수점을 쉼표로 적는 습관도 받는다 (62,5 → 62.5)
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function clampWeight(v: unknown): number {
  const n = toNumber(v)
  return Number.isNaN(n) || n < 0 ? 0 : round2(n)
}

/**
 * 횟수를 고친다. 완료하기 전에 고치면 계획을 바꾼 것이다.
 * 완료한 세트를 채워 둔(계획한) 횟수보다 적게 고치면 실패 세트로 표시하고 계획 횟수를 남긴다.
 * 계획만큼 다시 고치면 실패 표시를 지운다.
 */
export function withReps(set: SetEntry, reps: number): Partial<SetEntry> {
  // 실패를 직접 고른 세트(또는 이미 실패인 세트)는 완료 전이어도 계획 횟수를 기준으로 본다
  const chosenFail = set.failed && set.target !== undefined
  if (!set.done && !chosenFail) return { reps, target: undefined, failed: undefined }
  const target = set.target ?? set.reps
  if (target !== null && reps < target) return { reps, target, failed: true }
  return { reps, target: undefined, failed: undefined }
}

export function clampReps(v: unknown): number {
  const n = Math.floor(toNumber(v))
  return Number.isNaN(n) || n < 1 ? 1 : n
}

export function stepWeight(current: number, dir: 1 | -1, step: number): number {
  return clampWeight(current + dir * step)
}

/** 완료 세트가 있는 종목만, 완료한 세트만 남긴다 */
export function completedItems(s: Session): SessionItem[] {
  return s.items
    .map(it => ({ ...it, sets: it.sets.filter(x => x.done) }))
    .filter(it => it.sets.length > 0)
}

/**
 * 세트마다 부르는 이름. 워밍업은 "워밍업"(여럿이면 "워밍업 2"), 나머지는 워밍업을 빼고 센 번호로 "1세트", "2세트"…
 * 화면의 번호 칸에는 워밍업이 W, 나머지는 이 번호로 보인다
 */
export function setNames(sets: SetEntry[]): string[] {
  const warmups = sets.filter(s => s.kind === 'warmup').length
  let w = 0
  let n = 0
  return sets.map(s => (s.kind === 'warmup' ? (warmups > 1 ? `워밍업 ${++w}` : '워밍업') : `${++n}세트`))
}

/** 세트 수로 셀 세트: 워밍업은 뺀다 */
export const countedSets = (sets: SetEntry[]): SetEntry[] => sets.filter(s => s.kind !== 'warmup')

/** 기록으로 치는 것: 완료한 세트 중 워밍업을 뺀 것. 요약·통계·최고 기록은 이것만 본다 */
export function workingItems(s: Session): SessionItem[] {
  return s.items
    .map(it => ({ ...it, sets: it.sets.filter(x => x.done && x.kind !== 'warmup') }))
    .filter(it => it.sets.length > 0)
}

/** 1lb = 0.45359237kg */
export const LB_TO_KG = 0.45359237
export const lbToKg = (lb: number) => round2(lb * LB_TO_KG)
/** 고칠 때 칸에 보여 줄 lb (소수 한 자리) */
export const kgToLb = (kg: number) => Math.round((kg / LB_TO_KG) * 10) / 10

/**
 * 무게 칸에 적은 글을 kg으로 읽는다. 숫자 뒤 lb·lbs·파운드는 lb, kg은 kg.
 * 단위가 없으면 lbInput일 때 lb, 아니면 kg
 */
export function parseWeight(raw: string, lbInput = false): number {
  const m = /^\s*([\d.,]+)\s*(lbs?|파운드|kg)?\s*$/i.exec(raw)
  if (!m) return clampWeight(raw)
  const n = clampWeight(m[1])
  const unit = m[2]?.toLowerCase()
  return unit === 'kg' || (!unit && !lbInput) ? n : lbToKg(n)
}

export function formatWeight(w: number): string {
  return String(round2(w))
}

export function clampSec(v: unknown): number {
  const n = Math.floor(toNumber(v))
  return Number.isNaN(n) || n < 0 ? 0 : n
}

/** 거리. 비었거나 0 이하면 기록하지 않은 것으로 본다 */
export function clampKm(v: unknown): number | null {
  const n = toNumber(v)
  return Number.isNaN(n) || n <= 0 ? null : round2(n)
}

/** "32:10" → 1930초, "32" → 32분, "1:05:00" → 3900초 */
export function parseDuration(text: string): number {
  const parts = text.trim().split(':').map(p => Number(p))
  if (parts.length === 0 || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0)) return 0
  if (text.trim() === '') return 0
  if (parts.length === 1) return Math.round(parts[0] * 60)
  const [h, m, sec] = parts.length === 3 ? parts : [0, ...parts]
  return Math.round(h * 3600 + m * 60 + sec)
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const rest = String(sec % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

function lineText(ex: Exercise | undefined, sets: SetEntry[], bodyWeight: number | null = null): string {
  const mode = ex?.mode
  if (mode === 'time_distance') {
    const sec = sets.reduce((a, s) => a + (s.sec ?? 0), 0)
    const km = round2(sets.reduce((a, s) => a + (s.km ?? 0), 0))
    return km > 0 ? `${formatDuration(sec)} · ${km}${ex?.distanceUnit ?? 'km'}` : formatDuration(sec)
  }
  const n = `${sets.length}세트`
  if (mode === 'time') return `${n} · 최고 ${formatDuration(Math.max(...sets.map(s => s.sec ?? 0)))}`
  if (mode === 'reps') {
    const top = sets.reduce((a, b) => ((b.reps ?? 0) > (a.reps ?? 0) ? b : a))
    const added = (top.weight ?? 0) > 0 ? ` (+${formatWeight(top.weight ?? 0)}kg)` : ''
    return `${n} · 최고 ${top.reps ?? 0}회${added}`
  }
  if (mode === 'assist_reps') {
    const least = sets.reduce((a, b) => ((b.weight ?? 0) < (a.weight ?? 0) ? b : a))
    if (bodyWeight !== null) {
      const assist = least.weight ?? 0
      return `${n} · 실제 ${formatWeight(assistedLoad(bodyWeight, assist))}kg (체중 ${formatWeight(bodyWeight)} − 보조 ${formatWeight(assist)}) × ${least.reps ?? 0}`
    }
    return `${n} · 보조 최소 ${formatWeight(least.weight ?? 0)}kg × ${least.reps ?? 0}`
  }
  const top = sets.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) ? b : a))
  return `${n} · 최고 ${formatWeight(top.weight ?? 0)}kg × ${top.reps ?? 0}`
}

/** bodyWeightAt: 그날의 체중(모르면 null). 어시스트 종목을 실제 무게(체중 − 보조)로 보여 줄 때 쓴다 */
export function summarizeDay(
  sessions: Session[],
  exercises: Map<string, Exercise>,
  bodyWeightAt: (date: string) => number | null = () => null,
): DaySummary {
  const parts: PartId[] = []
  const lines: DaySummary['lines'] = []
  let minutes = 0
  let stretchPre = 0
  let stretchPost = 0
  for (const s of sessions) {
    if (s.endedAt === null) continue
    stretchPre += s.stretchPre.length
    stretchPost += s.stretchPost.length
    minutes += Math.max(0, Math.round((s.endedAt - s.startedAt) / 60000))
    for (const it of workingItems(s)) {
      const ex = exercises.get(it.exerciseId)
      if (ex && !parts.includes(ex.part)) parts.push(ex.part)
      lines.push({ exerciseId: it.exerciseId, name: ex?.name ?? '삭제된 종목', text: lineText(ex, it.sets, ex?.mode === 'assist_reps' ? bodyWeightAt(s.date) : null) })
    }
  }
  return { parts, minutes, lines, stretchPre, stretchPost }
}

/** 부위별로 마지막으로 한 날이 며칠 전인지. 한 적 없으면 null */
export function partRecency(
  sessions: Session[],
  exercises: Map<string, Exercise>,
  todayKey: string,
): Record<PartId, number | null> {
  const out = Object.fromEntries(PART_IDS.map(p => [p, null])) as Record<PartId, number | null>
  for (const s of sessions) {
    if (s.endedAt === null) continue
    const days = daysBetween(s.date, todayKey)
    if (days < 0) continue
    for (const it of workingItems(s)) {
      const part = exercises.get(it.exerciseId)?.part
      if (!part) continue
      const cur = out[part]
      if (cur === null || days < cur) out[part] = days
    }
  }
  return out
}

const STALE_AFTER_MS = 6 * 60 * 60 * 1000

/** 끝내지 않은 채 다음 날까지 남은 운동인가. 자정을 막 넘긴 운동은 아니다 */
export function isStaleSession(s: Session, now: number): boolean {
  return s.endedAt === null && daysBetween(s.date, dateKey(now)) > 0 && now - s.startedAt > STALE_AFTER_MS
}

/**
 * 탑세트 + 백오프에서 그 세트를 마친 뒤 쉴 초. 무겁고 힘든 세트일수록 길다.
 * 워밍업 1분(탑세트 직전 2분), 탑세트는 횟수에 따라 4분·3분·2분 30초, 백오프 2분. 데드·스쿼트는 탑·백오프에 1분 더.
 * 실패했거나 한계까지(RIR 0) 했으면 1분 더, 3회 이상 남겼으면 30초 덜 쉰다. max초를 넘지 않는다. 자동으로 정하지 않는 세트는 null
 */
export function autoRest(sets: SetEntry[], i: number, max = Infinity): number | null {
  const s = sets[i]
  if (!s?.restAuto) return null
  if (s.kind === 'warmup') return Math.min(max, sets[i + 1]?.kind === 'top' ? 120 : 60)
  if (s.kind !== 'top' && s.kind !== 'backoff') return null
  // 못 채운 세트는 계획한 횟수로 본다 (8회를 5회에서 실패해도 5회짜리 무거운 세트가 아니다)
  const reps = s.target ?? s.reps ?? 0
  const base = s.kind === 'backoff' ? 120 : reps <= 5 ? 240 : reps <= 8 ? 180 : 150
  const effort = s.failed || s.rir === 0 ? 60 : s.rir !== undefined && s.rir >= 3 ? -30 : 0
  return Math.min(max, base + (s.restAuto === 'big' ? 60 : 0) + effort)
}

/** 그 세트 칸에 보이는 휴식: 직접 적은 값, 없으면 자동으로 정한 값, 그것도 없으면 종목 기본 휴식 */
export const restOf = (sets: SetEntry[], i: number, exerciseRest: number, max?: number): number => sets[i]?.restSec ?? autoRest(sets, i, max) ?? exerciseRest

/** 그 세트를 마친 뒤 쉴 초. 다음이 드랍세트면 바로 이어 하므로 null, 레스트-포즈면 20초 */
export function restAfter(sets: SetEntry[], i: number, exerciseRest: number, max?: number): number | null {
  const next = sets[i + 1]?.kind
  if (next === 'drop') return null
  if (next === 'rest_pause') return 20
  return restOf(sets, i, exerciseRest, max)
}

/** 휴식 칸 입력. 숫자만 적으면 초("90"), 콜론이 있으면 분:초("1:30"). 10~3600초. 비었거나 잘못 적으면 null */
export function parseRest(text: string): number | null {
  const parts = text.trim().split(':')
  if (parts.length > 2 || parts.some(p => p.trim() === '')) return null
  const nums = parts.map(Number)
  if (nums.some(n => !Number.isFinite(n) || n < 0)) return null
  const sec = nums.length === 2 ? nums[0] * 60 + nums[1] : nums[0]
  return Math.min(3600, Math.max(MIN_REST_SEC, Math.round(sec)))
}

/** i번 세트의 종류를 바꾼다. null은 일반 세트. 탑세트는 하나뿐이고, 손으로 고른 백오프는 자동 계산하지 않는다 */
export function applyKind(sets: SetEntry[], i: number, kind: SetKind | null): SetEntry[] {
  return sets.map((s, k) => {
    if (k === i) {
      const { kind: _k, auto: _a, ...rest } = s
      if (kind === null) return rest
      return kind === 'backoff' ? { ...rest, kind, auto: false } : { ...rest, kind }
    }
    if (kind === 'top' && s.kind === 'top') {
      const { kind: _k, ...rest } = s
      return rest
    }
    return s
  })
}

/**
 * 운동 전체의 세트 수와 볼륨(워밍업을 뺀 완료 세트의 무게×횟수 합, kg).
 * 보조 무게 종목은 체중을 알면 (체중 − 보조) × 횟수를 넣고, 모르면 넣지 않는다
 */
export function sessionTotals(
  items: SessionItem[],
  exercises?: Map<string, Exercise>,
  bodyWeight: number | null = null,
): { done: number; total: number; volume: number } {
  let done = 0
  let total = 0
  let volume = 0
  for (const it of items) {
    const assisted = exercises?.get(it.exerciseId)?.mode === 'assist_reps'
    for (const s of it.sets) {
      // 워밍업은 세트 수에도 볼륨에도 넣지 않는다
      if (s.kind === 'warmup') continue
      total++
      if (!s.done) continue
      done++
      if (!assisted) volume += (s.weight ?? 0) * (s.reps ?? 0)
      else if (bodyWeight !== null) volume += assistedLoad(bodyWeight, s.weight ?? 0) * (s.reps ?? 0)
    }
  }
  return { done, total, volume: round2(volume) }
}

export function formatVolume(kg: number): string {
  return kg < 1000 ? `${Math.round(kg)}kg` : `${(kg / 1000).toFixed(1)}톤`
}
