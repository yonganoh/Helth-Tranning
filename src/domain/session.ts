import { dateKey, daysBetween } from './date'
import { PART_IDS } from './parts'
import type { DaySummary, Exercise, PartId, Session, SessionItem, SetEntry } from './types'

const FIRST_TIME_SETS = 3
const FIRST_TIME_REPS = 10

export function initialSets(ex: Exercise, last: SessionItem | undefined): SetEntry[] {
  const done = last?.sets.filter(s => s.done) ?? []
  if (done.length > 0) return done.map(s => ({ ...s, done: false }))
  const blank: SetEntry = {
    weight: ex.mode === 'weight_reps' ? 0 : null,
    reps: ex.mode === 'weight_reps' || ex.mode === 'reps' ? FIRST_TIME_REPS : null,
    sec: null,
    km: null,
    done: false,
  }
  return Array.from({ length: FIRST_TIME_SETS }, () => ({ ...blank }))
}

function toNumber(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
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

export function formatWeight(w: number): string {
  return String(round2(w))
}

function lineText(mode: Exercise['mode'] | undefined, sets: SetEntry[]): string {
  const n = `${sets.length}세트`
  if (mode === 'reps') {
    return `${n} · 최고 ${Math.max(...sets.map(s => s.reps ?? 0))}회`
  }
  const top = sets.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) ? b : a))
  return `${n} · 최고 ${formatWeight(top.weight ?? 0)}kg × ${top.reps ?? 0}`
}

export function summarizeDay(sessions: Session[], exercises: Map<string, Exercise>): DaySummary {
  const parts: PartId[] = []
  const lines: DaySummary['lines'] = []
  let minutes = 0
  for (const s of sessions) {
    if (s.endedAt === null) continue
    minutes += Math.max(0, Math.round((s.endedAt - s.startedAt) / 60000))
    for (const it of completedItems(s)) {
      const ex = exercises.get(it.exerciseId)
      if (ex && !parts.includes(ex.part)) parts.push(ex.part)
      lines.push({ exerciseId: it.exerciseId, name: ex?.name ?? '삭제된 종목', text: lineText(ex?.mode, it.sets) })
    }
  }
  return { parts, minutes, lines }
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
    for (const it of completedItems(s)) {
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
