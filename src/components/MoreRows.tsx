import { useState, type ReactNode } from 'react'

/** 표의 줄이 많으면 처음 몇 개만 보이고, 버튼으로 나머지를 펼친다. 그래프의 모든 값을 글로도 볼 수 있게 한다 */
export function useMoreRows<T>(rows: T[], first: number): { shown: T[]; more: ReactNode } {
  const [all, setAll] = useState(false)
  const hidden = rows.length - first
  if (all || hidden <= 0) return { shown: rows, more: null }
  return {
    shown: rows.slice(0, first),
    more: (
      <button type="button" onClick={() => setAll(true)} className="h-11 w-full rounded-lg border text-sm font-semibold text-primary">
        이전 기록 {hidden}개 더 보기
      </button>
    ),
  }
}
