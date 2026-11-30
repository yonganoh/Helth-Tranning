import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { TrendChart } from '@/components/TrendChart'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { allBodyEntries, listBodyMetrics, setBodyEntry } from '@/db/repo'
import { metricSummary } from '@/domain/body'
import { dateKey, parseDateKey } from '@/domain/date'
import { periodStart } from '@/domain/stats'
import type { BodyEntry, BodyMetric } from '@/domain/types'

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`

function MetricCard({ metric, entries, from }: { metric: BodyMetric; entries: BodyEntry[]; from: string }) {
  const summary = metricSummary(entries, from)
  return (
    <section aria-label={metric.name} className="flex flex-col gap-2 rounded-2xl border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{metric.name}</h2>
        {summary && summary.delta !== null && (
          <span className="num text-xs text-muted-foreground">
            최근 30일 {signed(summary.delta)}
            {metric.unit}
          </span>
        )}
      </div>
      {!summary ? (
        <p className="text-sm text-muted-foreground">기록 없음</p>
      ) : (
        <>
          <p className="num">
            <span className="text-3xl font-bold">{summary.latest}</span> <span className="text-sm text-muted-foreground">{metric.unit}</span>
          </p>
          <p className="text-xs text-muted-foreground">{dayText(summary.latestDate)} 기록</p>
          {entries.length >= 2 && <TrendChart points={entries.map(e => ({ date: e.date, value: e.value }))} unit={metric.unit} />}
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 font-normal">날짜</th>
                <th className="py-1 text-right font-normal">{metric.name}</th>
              </tr>
            </thead>
            <tbody>
              {[...entries].reverse().slice(0, 6).map(e => (
                <tr key={e.id} className="border-t">
                  <td className="py-2">{dayText(e.date)}</td>
                  <td className="num py-2 text-right">
                    {e.value}
                    {metric.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

function EntryDialog({ metrics, entries, onClose }: { metrics: BodyMetric[]; entries: BodyEntry[]; onClose: () => void }) {
  const today = dateKey(Date.now())
  const valuesOn = (date: string) =>
    Object.fromEntries(metrics.map(m => [m.id, String(entries.find(e => e.metricId === m.id && e.date === date)?.value ?? '')]))
  const [date, setDate] = useState(today)
  const [values, setValues] = useState<Record<string, string>>(() => valuesOn(today))
  const [error, setError] = useState('')

  const changeDate = (next: string) => {
    setDate(next)
    // 이미 적은 날짜를 고르면 그날 값을 불러와 고칠 수 있게 한다
    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setValues(valuesOn(next))
  }

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      setError('날짜는 오늘까지의 날짜로 골라 주세요.')
      return
    }
    const parsed: [string, number | null][] = []
    for (const m of metrics) {
      const raw = (values[m.id] ?? '').trim().replace(',', '.')
      if (raw === '') {
        parsed.push([m.id, null])
        continue
      }
      const n = Number(raw)
      if (!Number.isFinite(n) || n <= 0) {
        setError(`${m.name} 값은 0보다 큰 숫자로 적어 주세요.`)
        return
      }
      parsed.push([m.id, Math.round(n * 100) / 100])
    }
    for (const [id, value] of parsed) await setBodyEntry(id, date, value)
    onClose()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>신체 기록</DialogTitle>
          <DialogDescription>잰 항목만 적으세요. 이미 적은 날짜를 고르면 그날 값을 고칠 수 있고, 비우고 저장하면 지워집니다.</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm">
          날짜
          <Input type="date" max={today} value={date} onChange={e => changeDate(e.target.value)} className="h-11" />
        </label>
        {metrics.map(m => (
          <label key={m.id} className="flex flex-col gap-1 text-sm">
            {m.name} ({m.unit})
            <Input
              inputMode="decimal"
              value={values[m.id] ?? ''}
              onChange={e => setValues(v => ({ ...v, [m.id]: e.target.value }))}
              className="num h-11"
            />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>취소</Button>
          <Button className="h-11" onClick={() => void save()}>저장</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function BodyPage() {
  const metrics = useLiveQuery(listBodyMetrics, [])
  const entries = useLiveQuery(allBodyEntries, [])
  const [adding, setAdding] = useState(false)
  if (!metrics || !entries) return null
  const shown = metrics.filter(m => !m.hidden)
  const from = periodStart(dateKey(Date.now()), 'month')

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">신체</h1>
      <Button className="h-14 text-base font-bold" onClick={() => setAdding(true)}>기록 추가</Button>
      {shown.map(m => <MetricCard key={m.id} metric={m} entries={entries.filter(e => e.metricId === m.id)} from={from} />)}
      <p className="text-xs text-muted-foreground">항목은 설정에서 추가하거나 숨길 수 있습니다.</p>
      {adding && <EntryDialog metrics={shown} entries={entries} onClose={() => setAdding(false)} />}
    </div>
  )
}
