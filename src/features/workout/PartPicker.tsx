import { useLiveQuery } from 'dexie-react-hooks'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { allFinishedSessions } from '@/db/repo'
import { dateKey } from '@/domain/date'
import { STRENGTH_PARTS } from '@/domain/parts'
import { partRecency } from '@/domain/session'
import type { PartId } from '@/domain/types'
import { BodyMap } from './BodyMap'

function ago(days: number | null): string {
  if (days === null) return '기록 없음'
  return days === 0 ? '오늘' : `${days}일 전`
}

export function PartPicker({ onPick }: { onPick: (part: PartId) => void }) {
  const settings = useSettings()
  const exercises = useExercisesMap()
  const sessions = useLiveQuery(allFinishedSessions, [])
  if (!sessions || exercises.size === 0) return null
  const recency = partRecency(sessions, exercises, dateKey(Date.now()))

  return (
    <div className="flex flex-col gap-3">
      <BodyMap recency={recency} colors={settings.partColors} onPick={onPick} />
      <p className="text-xs text-muted-foreground">색이 진할수록 최근에 한 부위입니다. 그림이나 아래 버튼을 누르세요.</p>
      <div className="grid grid-cols-3 gap-2">
        {STRENGTH_PARTS.map(p => (
          <button
            key={p}
            type="button"
            onClick={() => onPick(p)}
            className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl border text-sm font-semibold"
          >
            <i className="h-1 w-6 rounded-full" style={{ background: settings.partColors[p] }} />
            {settings.partNames[p]}
            <small className="text-[11px] font-normal text-muted-foreground">{ago(recency[p])}</small>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onPick('cardio')}
        className="flex h-14 items-center justify-center gap-2 rounded-xl border text-sm font-semibold"
      >
        <i className="h-1 w-6 rounded-full" style={{ background: settings.partColors.cardio }} />
        {settings.partNames.cardio}
        <small className="text-[11px] font-normal text-muted-foreground">{ago(recency.cardio)}</small>
      </button>
    </div>
  )
}
