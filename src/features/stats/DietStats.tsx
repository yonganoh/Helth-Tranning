import { useLiveQuery } from 'dexie-react-hooks'
import { useMoreRows } from '@/components/MoreRows'
import { TrendChart } from '@/components/TrendChart'
import { mealsBetween } from '@/db/diet'
import { parseDateKey } from '@/domain/date'
import { eatenItems, mealTotals } from '@/domain/food'
import type { Meal } from '@/domain/types'

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}
const kcal = (n: number) => Math.round(n).toLocaleString('ko-KR')
const grams = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ko-KR')

/** 기간 안 식단: 음식을 하나라도 적은 날만 세어 하루 평균을 내고, 날짜별 칼로리를 보여 준다 */
export function DietStats({ from, to, periodText }: { from: string; to: string; periodText: string }) {
  const meals = useLiveQuery(() => mealsBetween(from, to), [from, to])
  const byDate = new Map<string, Meal[]>()
  // 먹지 않은 계획 음식은 세지 않는다
  for (const m of meals ?? []) if (eatenItems(m.items).length > 0) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m])
  const days = [...byDate.entries()].map(([date, list]) => ({ date, ...mealTotals(eatenItems(list.flatMap(m => m.items))) }))
  const { shown, more } = useMoreRows([...days].reverse(), 7)
  if (!meals || days.length === 0) return null
  const avg = (k: 'kcal' | 'prot') => days.reduce((a, d) => a + d[k], 0) / days.length

  return (
    <section aria-label="식단" className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-bold">식단</h2>
        <p className="text-xs text-muted-foreground">{periodText} · 음식을 기록한 날만 셉니다</p>
      </div>
      <p className="num text-sm">
        하루 평균 {kcal(avg('kcal'))}kcal · 단백질 {grams(avg('prot'))}g (기록한 {days.length}일)
      </p>
      {days.length >= 2 && <TrendChart points={days.map(d => ({ date: d.date, value: Math.round(d.kcal) }))} unit="kcal" />}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-normal">날짜</th>
            <th className="py-1 text-right font-normal">칼로리</th>
            <th className="py-1 text-right font-normal">단백질</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(d => (
            <tr key={d.date} className="border-t">
              <td className="py-2">{dayText(d.date)}</td>
              <td className="num py-2 text-right">{kcal(d.kcal)}kcal</td>
              <td className="num py-2 text-right">{grams(d.prot)}g</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </section>
  )
}
