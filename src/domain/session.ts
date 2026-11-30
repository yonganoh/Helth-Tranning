import { dateKey, daysBetween } from './date'
import { PART_IDS } from './parts'
import type { DaySummary, Exercise, PartId, Session, SessionItem, SetEntry } from './types'

const FIRST_TIME_SETS = 3
const FIRST_TIME_REPS = 10

const FIRST_TIME_SEC = 30

function blankSet(mode: Exercise['mode']): SetEntry {
  return {
    weight: mode === 'weight_reps' ? 0 : null,
    reps: mode === 'weight_reps' || mode === 'reps' ? FIRST_TIME_REPS : null,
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
  if (done.length > 0) return done.map(({ kind: _kind, ...s }) => ({ ...s, done: false }))
  return Array.from({ length: FIRST_TIME_SETS }, () => blankSet(ex.mode))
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

/** 기록으로 치는 것: 완료한 세트 중 워밍업을 뺀 것. 요약·통계·최고 기록은 이것만 본다 */
export function workingItems(s: Session): SessionItem[] {
  return s.items
    .map(it => ({ ...it, sets: it.sets.filter(x => x.done && x.kind !== 'warmup') }))
    .filter(it => it.sets.length > 0)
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

function lineText(ex: Exercise | undefined, sets: SetEntry[]): string {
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
  const top = sets.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) ? b : a))
  return `${n} · 최고 ${formatWeight(top.weight ?? 0)}kg × ${top.reps ?? 0}`
}

export function summarizeDay(sessions: Session[], exercises: Map<string, Exercise>): DaySummary {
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
      lines.push({ exerciseId: it.exerciseId, name: ex?.name ?? '삭제된 종목', text: lineText(ex, it.sets) })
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
