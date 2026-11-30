/** 영양 값 표시: 소수 첫째 자리까지, 천 단위 쉼표 */
export const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ko-KR')
export const fmtKcal = (n: number) => Math.round(n).toLocaleString('ko-KR')

/** 0시부터 지난 분 → "9:30" */
export const clock = (at: number) => `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`

/** "9:30", "0930", "9" → 분. 알 수 없으면 null */
export function parseClock(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2})(?::?(\d{2}))?$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  return h < 24 && min < 60 ? h * 60 + min : null
}

export const nowMinutes = () => {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}
