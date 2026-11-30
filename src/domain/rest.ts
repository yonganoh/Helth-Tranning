import type { Exercise, Settings } from './types'

export const MIN_REST_SEC = 10

export function effectiveRest(ex: Exercise, s: Settings): number {
  return ex.restSec ?? s.restDefaultSec
}

export function remainingSec(endAt: number, now: number): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

export function formatClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}
