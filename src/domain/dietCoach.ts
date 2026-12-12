import { nutritionFor, proteinShare, type Food } from './food'
import type { Goal } from './dietTarget'

// ── 남은 목표 채우기 추천 ───────────────────────────────────────────

export interface Remaining {
  /** 남은 칼로리. 목표가 없으면 null. 넘었으면 0 아래 */
  kcal: number | null
  prot: number | null
}

export interface Candidate {
  food: Food
  /** 평소 먹는 양. 없으면(기본 음식) 남은 단백질에 맞춰 정한다 */
  usual: number | null
}

export interface Pick {
  food: Food
  amount: number
  kcal: number
  prot: number
}

/** 기본 단백질 음식 (먹은 기록이 적을 때 채운다). 식약처 데이터에서 이 검색어의 첫 음식 */
export const BASIC_PROTEIN_QUERIES = ['닭고기 가슴 삶은', '달걀 삶은', '돼지고기 안심 삶은', '소고기 우둔', '오징어 삶은', '새우 삶은', '요구르트 그릭', '우유']

const MIN_SHARE = 0.25
/** 한 번에 먹기 알맞은 단백질 양 */
const MAX_PROT_PER_PICK = 40

/**
 * 남은 단백질을 채우기 좋은 음식. 칼로리의 25% 이상이 단백질이고, 남은 칼로리 안에 드는 것만,
 * 같은 칼로리에 단백질이 많은 순으로 고른다. 평소 먹는 음식이 기본 음식보다 먼저다(같은 비율이면).
 */
export function suggestForRemaining(cands: Candidate[], left: Remaining, limit = 5): Pick[] {
  if (left.prot === null || left.prot < 5) return []
  const room = left.kcal === null ? Infinity : left.kcal + 30
  if (room <= 30) return []
  const seen = new Set<string>()
  const out: (Pick & { share: number; usual: boolean })[] = []
  for (const { food, usual } of cands) {
    if (seen.has(food.id)) continue
    seen.add(food.id)
    const share = proteinShare(food)
    if (share < MIN_SHARE || food.prot <= 0) continue
    // 기본 음식은 남은 단백질(한 번에 최대 40g)을 채우는 양(10g 단위, 50~250g), 남은 칼로리를 넘으면 줄인다
    const want = Math.min(left.prot, MAX_PROT_PER_PICK)
    let amount = usual ?? Math.min(250, Math.max(50, Math.round(((want / food.prot) * 100) / 10) * 10))
    if (usual === null && food.kcal > 0 && (amount * food.kcal) / 100 > room) amount = Math.floor((room / food.kcal) * 10) * 10
    if (amount < 30) continue
    const n = nutritionFor(food, amount)
    if (n.kcal > room || n.prot < 5) continue
    out.push({ food, amount, kcal: Math.round(n.kcal), prot: Math.round(n.prot), share, usual: usual !== null })
  }
  out.sort((a, b) => b.share - a.share || Number(b.usual) - Number(a.usual))
  return out.slice(0, limit).map(({ food, amount, kcal, prot }) => ({ food, amount, kcal, prot }))
}

// ── 기록으로 본 실제 유지 칼로리 ───────────────────────────────────

/** 지방 1kg ≈ 7,700kcal */
const KCAL_PER_KG = 7700
/** 이만큼 안 먹은 날은 기록을 빼먹은 날로 보고 뺀다 */
export const MIN_LOGGED_KCAL = 800
export const MIN_DAYS = 10
const MIN_WEIGHTS = 3
const MIN_SPAN = 10

/** 목표별 알맞은 주간 체중 변화 (몸무게 대비 %) */
export const RATE_RANGE: Record<Goal, [number, number]> = { lose: [-1, -0.5], keep: [-0.25, 0.25], gain: [0.25, 0.5] }
/** 목표 칼로리를 정할 때 노리는 주간 변화 (%) */
const AIM: Record<Goal, number> = { lose: -0.5, keep: 0, gain: 0.25 }

export interface Calibration {
  /** 기록으로 본 실제 유지 칼로리 */
  tdee: number
  avgIntake: number
  loggedDays: number
  weightCount: number
  /** 주당 체중 변화 (kg, 추세선 기준) */
  weeklyKg: number
  /** 주당 체중 변화 (몸무게 대비 %) */
  weeklyPct: number
  latestWeight: number
  /** 목표에 맞춘 칼로리 제안 */
  suggestKcal: number
  /** 목표 범위와 비교: 'slow' 느림, 'ok' 알맞음, 'fast' 빠름 (방향은 목표 쪽 기준) */
  pace: 'slow' | 'ok' | 'fast'
}

const dayNo = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86_400_000

/**
 * 먹은 칼로리 평균과 체중 추세(최소제곱 직선)로 실제 유지 칼로리를 거꾸로 계산한다.
 * 유지 칼로리 = 평균 섭취 − (하루 체중 변화 × 7,700). 기록 10일, 체중 3번(10일 이상 간격)이 안 되면 null.
 */
export function calibrate(intake: { date: string; kcal: number }[], weights: { date: string; value: number }[], goal: Goal): Calibration | null {
  const days = intake.filter(d => d.kcal >= MIN_LOGGED_KCAL)
  const ws = weights.filter(w => w.value > 0).sort((a, b) => a.date.localeCompare(b.date))
  if (days.length < MIN_DAYS || ws.length < MIN_WEIGHTS) return null
  const xs = ws.map(w => dayNo(w.date))
  if (xs[xs.length - 1] - xs[0] < MIN_SPAN) return null
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ws.reduce((a, w) => a + w.value, 0) / ws.length
  let sxy = 0
  let sxx = 0
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ws[i].value - my)
    sxx += (x - mx) ** 2
  })
  const perDay = sxy / sxx
  const avgIntake = days.reduce((a, d) => a + d.kcal, 0) / days.length
  const tdee = Math.round((avgIntake - perDay * KCAL_PER_KG) / 10) * 10
  // 마지막 체중은 추세선 위의 값 (하루 오르내림을 덜 탄다)
  const latestWeight = Math.round((my + perDay * (xs[xs.length - 1] - mx)) * 10) / 10
  const weeklyKg = Math.round(perDay * 7 * 100) / 100
  const weeklyPct = Math.round(((perDay * 7) / latestWeight) * 1000) / 10
  const suggestKcal = Math.round((tdee + ((AIM[goal] / 100) * latestWeight * KCAL_PER_KG) / 7) / 10) * 10
  const [lo, hi] = RATE_RANGE[goal]
  // 감량은 덜 빠지면(−0.5보다 큼) 느림, 증량은 덜 찌면 느림. 유지는 범위를 벗어나면 빠름
  const pace = goal === 'lose' ? (weeklyPct > hi ? 'slow' : weeklyPct < lo ? 'fast' : 'ok')
    : goal === 'gain' ? (weeklyPct < lo ? 'slow' : weeklyPct > hi ? 'fast' : 'ok')
      : weeklyPct < lo || weeklyPct > hi ? 'fast' : 'ok'
  return { tdee, avgIntake: Math.round(avgIntake), loggedDays: days.length, weightCount: ws.length, weeklyKg, weeklyPct, latestWeight, suggestKcal, pace }
}

/** 신체 항목 하나의 기간 안 변화 (허리둘레·체지방률 등 참고용). 값이 2개 미만이면 null */
export function changeOver(entries: { date: string; value: number }[]): { from: number; to: number; delta: number } | null {
  if (entries.length < 2) return null
  const s = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  const from = s[0].value
  const to = s[s.length - 1].value
  return { from, to, delta: Math.round((to - from) * 10) / 10 }
}
