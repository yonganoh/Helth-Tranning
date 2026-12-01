import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMoreRows } from '@/components/MoreRows'
import { TrendChart } from '@/components/TrendChart'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { requestDriveBackup } from '@/db/driveSync'
import { allBodyEntries, listBodyMetrics, setBodyEntry } from '@/db/repo'
import { metricSummary } from '@/domain/body'
import { dateKey, parseDateKey } from '@/domain/date'
import { periodStart } from '@/domain/stats'
import type { BodyEntry, BodyMetric } from '@/domain/types'

const dayText = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}
/** 몸무게·둘레 등으로 나올 수 없는 값을 걸러 내는 상한 (오타 방지) */
const MAX_VALUE = 1000
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`

function MetricCard({ metric, entries, from }: { metric: BodyMetric; entries: BodyEntry[]; from: string }) {
  const summary = metricSummary(entries, from)
  const { shown, more } = useMoreRows([...entries].reverse(), 6)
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
              {shown.map(e => (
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
          {more}
        </>
      )}
    </section>
  )
}

function EntryDialog({ metrics, entries, initialDate, onClose }: { metrics: BodyMetric[]; entries: BodyEntry[]; initialDate?: string; onClose: () => void }) {
  const today = dateKey(Date.now())
  const startDate = initialDate && initialDate <= today ? initialDate : today
  const valuesOn = (date: string) =>
    Object.fromEntries(metrics.map(m => [m.id, String(entries.find(e => e.metricId === m.id && e.date === date)?.value ?? '')]))
  const [date, setDate] = useState(startDate)
  const [values, setValues] = useState<Record<string, string>>(() => valuesOn(startDate))
  // 사용자가 손댄 칸. 날짜를 바꿔도 이 칸의 값은 덮어쓰지 않는다
  const [touched, setTouched] = useState<string[]>([])
  const [error, setError] = useState('')

  const changeDate = (next: string) => {
    setDate(next)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return
    // 이미 적은 날짜를 고르면 그날 값을 불러온다. 방금 직접 적은 칸은 그대로 둔다
    const stored = valuesOn(next)
    setValues(v => Object.fromEntries(metrics.map(m => [m.id, touched.includes(m.id) ? (v[m.id] ?? '') : stored[m.id]])))
  }

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < '2000-01-01') {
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
      const value = Math.round(n * 100) / 100
      if (!Number.isFinite(n) || value <= 0) {
        setError(`${m.name} 값은 0보다 큰 숫자로 적어 주세요.`)
        return
      }
      if (value > MAX_VALUE) {
        setError(`${m.name} 값이 너무 큽니다. 다시 확인해 주세요.`)
        return
      }
      parsed.push([m.id, value])
    }
    for (const [id, value] of parsed) await setBodyEntry(id, date, value)
    void requestDriveBackup()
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
              onChange={e => {
                setValues(v => ({ ...v, [m.id]: e.target.value }))
                setTouched(t => (t.includes(m.id) ? t : [...t, m.id]))
              }}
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
  // 달력에서 "신체 기록"을 고르면 ?add=날짜로 와서 그 날짜로 기록 창이 바로 열린다
  const [params, setParams] = useSearchParams()
  const addDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get('add') ?? '') ? params.get('add')! : undefined
  const [adding, setAdding] = useState(addDate !== undefined)
  if (!metrics || !entries) return null
  const shown = metrics.filter(m => !m.hidden)
  const from = periodStart(dateKey(Date.now()), 'month')

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">신체</h1>
      <Button className="h-14 text-base font-bold" onClick={() => setAdding(true)}>기록 추가</Button>
      {shown.map(m => <MetricCard key={m.id} metric={m} entries={entries.filter(e => e.metricId === m.id)} from={from} />)}
      <p className="text-xs text-muted-foreground">항목은 설정에서 추가하거나 숨길 수 있습니다.</p>
      {adding && (
        <EntryDialog
          metrics={shown}
          entries={entries}
          initialDate={addDate}
          onClose={() => {
            setAdding(false)
            if (addDate) setParams({}, { replace: true })
          }}
        />
      )}
    </div>
  )
}
