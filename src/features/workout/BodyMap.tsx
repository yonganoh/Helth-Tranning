import Model, { type IExerciseData, type IMuscleStats, type Muscle } from 'react-body-highlighter'
import { STRENGTH_PARTS } from '@/domain/parts'
import type { PartId } from '@/domain/types'

/** 그림의 근육 → 앱 부위. 머리는 누를 수 없다 */
const MUSCLE_PART: Partial<Record<Muscle, PartId>> = {
  chest: 'chest',
  trapezius: 'back', 'upper-back': 'back', 'lower-back': 'back',
  'front-deltoids': 'shoulder', 'back-deltoids': 'shoulder', neck: 'shoulder',
  biceps: 'arm', triceps: 'arm', forearm: 'arm',
  abs: 'core', obliques: 'core',
  quadriceps: 'leg', hamstring: 'leg', calves: 'leg', gluteal: 'leg', adductor: 'leg', abductors: 'leg',
  knees: 'leg', 'left-soleus': 'leg', 'right-soleus': 'leg',
}

/** 최근에 한 부위일수록 진하게: 0~2일 진하게, 3~6일 중간, 그 밖 연하게 */
function alphaFor(days: number | null): string {
  if (days === null) return '33'
  if (days <= 2) return 'f2'
  if (days <= 6) return '8c'
  return '4d'
}

interface Props {
  recency: Record<PartId, number | null>
  colors: Record<PartId, string>
  onPick: (part: PartId) => void
}

export function BodyMap({ recency, colors, onPick }: Props) {
  // 부위마다 frequency를 1..6으로 달리 주면 highlightedColors의 같은 순서 색이 칠해진다
  const data: IExerciseData[] = STRENGTH_PARTS.map((part, i) => ({
    name: part,
    frequency: i + 1,
    muscles: (Object.keys(MUSCLE_PART) as Muscle[]).filter(m => MUSCLE_PART[m] === part),
  }))
  const highlightedColors = STRENGTH_PARTS.map(p => colors[p] + alphaFor(recency[p]))
  const handle = (stats: IMuscleStats) => {
    const part = MUSCLE_PART[stats.muscle]
    if (part) onPick(part)
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['anterior', 'posterior'] as const).map(type => (
        <figure key={type} className="m-0 rounded-2xl bg-muted px-2 pb-2 pt-3 text-center">
          <Model
            type={type}
            data={data}
            highlightedColors={highlightedColors}
            bodyColor="var(--border)"
            onClick={handle}
            style={{ width: '100%', maxWidth: 150, margin: '0 auto' }}
          />
          <figcaption className="text-xs text-muted-foreground">{type === 'anterior' ? '앞' : '뒤'}</figcaption>
        </figure>
      ))}
    </div>
  )
}
