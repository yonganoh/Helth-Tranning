import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { parseDateKey } from '@/domain/date'

const shortDate = (t: number) => {
  const d = new Date(t)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export interface ChartPoint {
  /** 날짜 (YYYY-MM-DD). 가로축은 날짜 간격대로 벌어진다 */
  date: string
  value: number
  /** 최고 기록을 넘긴 날 */
  record?: boolean
}

interface DotProps {
  cx?: number
  cy?: number
  payload?: ChartPoint
}

// 점은 8px 이상, 배경색 2px 테두리로 선과 겹쳐도 보이게 한다. 최고 기록은 조금 더 크게
function Dot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined) return null
  return <circle cx={cx} cy={cy} r={payload?.record ? 6 : 4} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
}

/** 한 가지 값의 시간 흐름. 시리즈가 하나라 범례는 두지 않고 제목이 무엇인지 말한다 */
export function TrendChart({ points, unit }: { points: ChartPoint[]; unit: string }) {
  // 기록 사이가 길면 그만큼 떨어져 보이도록 가로축을 시간으로 둔다
  const data = points.map(p => ({ ...p, t: parseDateKey(p.date).getTime() }))
  // 세로축은 값의 범위에 여유를 두어, 작은 변화가 절벽처럼 보이지 않게 한다
  const values = points.map(p => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = Math.max((max - min) * 0.5, Math.abs(max) * 0.02, 1)
  const domain: [number, number] = [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)]
  return (
    <div className="h-44 w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart accessibilityLayer={false} data={data} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeWidth={1} vertical={false} />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={shortDate} tickCount={4} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} minTickGap={24} />
          <YAxis
            width={44}
            domain={domain}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            allowDecimals
          />
          <Tooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            labelFormatter={label => shortDate(Number(label))}
            formatter={value => [`${value}${unit}`, '']}
            separator=""
            contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--foreground)', fontSize: 12 }}
            labelStyle={{ color: 'var(--muted-foreground)' }}
          />
          <Line type="linear" dataKey="value" stroke="var(--primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" dot={<Dot />} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
