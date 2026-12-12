/** 가민 HRV 상태 */
export type Hrv = 'balanced' | 'unbalanced' | 'low' | 'poor'
export const HRV_LABELS: Record<Hrv, string> = { balanced: '균형', unbalanced: '불균형', low: '낮음', poor: '나쁨' }
export const HRVS: Hrv[] = ['balanced', 'unbalanced', 'low', 'poor']

/** 몸 느낌 1~5 (근육통·피로를 직접) */
export const FEEL_LABELS = ['', '많이 아픔', '뻐근함', '보통', '좋음', '최상']

/** 하루 아침 컨디션. 적지 않은 칸은 null */
export interface Condition {
  date: string
  /** 수면 점수 0~100 */
  sleep: number | null
  /** 아침 바디 배터리 0~100 */
  battery: number | null
  /** 트레이닝 준비 상태 0~100 */
  readiness: number | null
  hrv: Hrv | null
  feel: 1 | 2 | 3 | 4 | 5 | null
}

export type Level = 'good' | 'normal' | 'caution' | 'low'
export const LEVEL_LABELS: Record<Level, string> = { good: '좋음', normal: '보통', caution: '조금 낮음', low: '낮음' }

export interface Assessment {
  level: Level
  /** 한 줄 추천 */
  title: string
  /** 덧붙이는 말 */
  advice: string[]
  /** 판정에 걸린 값 */
  reasons: string[]
  /** 횟수 범위 자동 증량을 보류하는가 */
  holdProgress: boolean
}

export const isEmpty = (c: Condition) => c.sleep === null && c.battery === null && c.readiness === null && c.hrv === null && c.feel === null

/**
 * 가민 기준에 맞춘 판정. 낮음 신호: 준비 상태 50 미만(25 미만은 2개로), 수면 60 미만, 바디 배터리 40 미만,
 * HRV 낮음·나쁨, 몸 느낌 1~2(1은 2개로). 2개 이상이면 낮음, 1개거나 HRV 불균형이면 조금 낮음.
 * 준비 상태 75 이상(없으면 좋은 신호 3개 이상)이고 낮음 신호가 없으면 좋음.
 * previous: 그 전날까지의 기록 (며칠째 낮은지 본다)
 */
export function assess(c: Condition, previous: Condition[] = []): Assessment {
  const reasons: string[] = []
  let lows = 0
  let goods = 0
  const low = (n: number, why: string) => {
    lows += n
    reasons.push(why)
  }
  if (c.readiness !== null) {
    if (c.readiness < 25) low(2, `준비 상태 ${c.readiness} (매우 낮음)`)
    else if (c.readiness < 50) low(1, `준비 상태 ${c.readiness} (낮음)`)
    else if (c.readiness >= 75) goods++
  }
  if (c.sleep !== null) {
    if (c.sleep < 60) low(1, `수면 점수 ${c.sleep} (낮음)`)
    else if (c.sleep >= 80) goods++
  }
  if (c.battery !== null) {
    if (c.battery < 40) low(1, `바디 배터리 ${c.battery} (낮음)`)
    else if (c.battery >= 70) goods++
  }
  if (c.hrv === 'low' || c.hrv === 'poor') low(1, `HRV ${HRV_LABELS[c.hrv]}`)
  else if (c.hrv === 'unbalanced') reasons.push('HRV 불균형')
  else if (c.hrv === 'balanced') goods++
  if (c.feel !== null) {
    if (c.feel <= 2) low(c.feel === 1 ? 2 : 1, `몸 느낌 ${FEEL_LABELS[c.feel]}`)
    else if (c.feel >= 4) goods++
  }

  const level: Level =
    lows >= 2 ? 'low'
      : lows === 1 || c.hrv === 'unbalanced' ? 'caution'
        : (c.readiness !== null ? c.readiness >= 75 : goods >= 3) ? 'good'
          : 'normal'

  const advice: string[] = []
  let title: string
  if (level === 'good') title = '무게 올리기 좋은 날입니다. 탑세트·자동 증량 그대로 하세요.'
  else if (level === 'normal') title = '평소대로 하세요. 목표 RIR 1~2.'
  else if (level === 'caution') title = '가볍게 하세요. 오늘은 증량을 미루고 목표 RIR 2~3.'
  else {
    title = '회복 우선: 종목마다 세트 1개 줄이고 RIR 3 이상.'
    advice.push('무게를 5~10% 낮추거나, 가벼운 유산소·스트레칭으로 바꿔도 좋습니다.')
  }
  if (level === 'caution' || level === 'low') {
    // 오늘까지 며칠 연속 낮았는가 (어제부터 거슬러 올라가며, 기록이 빈 날에서 멈춘다)
    const byDate = new Map(previous.map(p => [p.date, p]))
    let streak = 1
    for (let d = prevDay(c.date); ; d = prevDay(d)) {
      const p = byDate.get(d)
      if (!p || isEmpty(p)) break
      const l = assess(p).level
      if (l !== 'caution' && l !== 'low') break
      streak++
    }
    if (streak >= 3) advice.push(`${streak}일째 컨디션이 낮습니다. 이번 주는 디로드(무게·세트를 줄인 주)를 고려하세요.`)
  }
  return { level, title, advice, reasons, holdProgress: level === 'caution' || level === 'low' }
}

function prevDay(key: string): string {
  const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10) - 1))
  return d.toISOString().slice(0, 10)
}

/** 0~100 점수 칸. 비었거나 범위 밖이면 null */
export function parseScore(text: string): number | null {
  const t = text.trim()
  if (!/^\d{1,3}$/.test(t)) return null
  const n = Number(t)
  return n <= 100 ? n : null
}

/** 숫자 칸에서 다음 칸으로 넘어가도 되는가: 세 자리이거나, 두 자리인데 100이 될 수 없을 때(10이 아닐 때) */
export const scoreComplete = (text: string) => /^\d{3}$/.test(text) || (/^\d{2}$/.test(text) && text !== '10')
