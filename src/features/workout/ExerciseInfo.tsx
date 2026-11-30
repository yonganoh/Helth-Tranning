import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Model, { type IExerciseData, type Muscle } from 'react-body-highlighter'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { db } from '@/db/db'
import { useSettings } from '@/db/hooks'
import { exerciseImageUrls, MUSCLE_ON_MAP, musclesKo, videoSearchUrl } from '@/domain/muscles'
import type { Exercise } from '@/domain/types'

function Photos({ ex }: { ex: Exercise }) {
  // 0: 첫 주소, 1: 예비 주소, 2: 둘 다 실패
  const [attempt, setAttempt] = useState(0)
  if (attempt >= 2) {
    return <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">사진을 불러오지 못했습니다. 인터넷 연결을 확인하세요.</p>
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {ex.images.slice(0, 2).map((path, i) => (
        <figure key={path} className="m-0 overflow-hidden rounded-xl bg-muted">
          <img
            src={exerciseImageUrls(path)[attempt]}
            alt={`${ex.name} 자세 ${i + 1}`}
            crossOrigin="anonymous"
            onError={() => setAttempt(n => Math.max(n, attempt + 1))}
            className="aspect-[4/3] w-full object-cover"
          />
          <figcaption className="py-1 text-center text-xs text-muted-foreground">{i === 0 ? '시작' : '끝'}</figcaption>
        </figure>
      ))}
    </div>
  )
}

function MuscleMap({ ex, color }: { ex: Exercise; color: string }) {
  const onMap = (names: string[]) => names.flatMap(n => MUSCLE_ON_MAP[n] ?? []) as Muscle[]
  // 보조 근육은 1번(연한 색), 주로 쓰는 근육은 2번(진한 색)
  const data: IExerciseData[] = [
    { name: 'secondary', frequency: 1, muscles: onMap(ex.secondaryMuscles.filter(m => !ex.primaryMuscles.includes(m))) },
    { name: 'primary', frequency: 2, muscles: onMap(ex.primaryMuscles) },
  ]
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['anterior', 'posterior'] as const).map(type => (
        <div key={type} className="rounded-xl bg-muted px-2 py-3">
          <Model type={type} data={data} highlightedColors={[`${color}59`, color]} bodyColor="var(--border)" style={{ width: '100%', maxWidth: 120, margin: '0 auto' }} />
        </div>
      ))}
    </div>
  )
}

export function ExerciseInfo({ exerciseId, onClose }: { exerciseId: string | null; onClose: () => void }) {
  const settings = useSettings()
  const ex = useLiveQuery(async () => (exerciseId ? ((await db.exercises.get(exerciseId)) ?? null) : null), [exerciseId])

  return (
    <Dialog open={exerciseId !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {ex && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>{ex.name}</DialogTitle>
              <DialogDescription>{ex.nameEn ?? settings.partNames[ex.part]}</DialogDescription>
            </DialogHeader>
            <a
              href={videoSearchUrl(`${ex.nameEn ?? ex.name} 운동 자세`)}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 items-center justify-center rounded-lg border text-sm font-semibold text-primary"
            >
              영상 찾기 (유튜브)
            </a>
            <Link
              to={`/stats?ex=${encodeURIComponent(ex.id)}`}
              onClick={onClose}
              className="flex h-11 items-center justify-center rounded-lg border text-sm font-semibold text-primary"
            >
              추세 보기
            </Link>
            {ex.images.length === 0 && ex.primaryMuscles.length === 0 ? (
              <p className="text-sm text-muted-foreground">이 종목은 자세 사진과 근육 정보가 없습니다.</p>
            ) : (
              <div className="flex flex-col gap-4">
                {ex.images.length > 0 && <Photos key={ex.id} ex={ex} />}
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">주로 쓰는 근육</dt>
                  <dd className="font-semibold">{musclesKo(ex.primaryMuscles)}</dd>
                  {ex.secondaryMuscles.length > 0 && (
                    <>
                      <dt className="text-muted-foreground">보조 근육</dt>
                      <dd>{musclesKo(ex.secondaryMuscles)}</dd>
                    </>
                  )}
                </dl>
                <MuscleMap ex={ex} color={settings.partColors[ex.part]} />
                <p className="text-xs text-muted-foreground">진한 색이 주로 쓰는 근육, 연한 색이 보조 근육입니다. 사진은 인터넷으로 받아 옵니다.</p>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
