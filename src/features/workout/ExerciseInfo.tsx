import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Model, { type IExerciseData, type Muscle } from 'react-body-highlighter'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { db } from '@/db/db'
import { useSettings } from '@/db/hooks'
import { matchExercises, setExerciseImageFrom, updateExercise } from '@/db/repo'
import { EXERCISE_VIDEOS, exerciseImageUrls, MUSCLE_ON_MAP, musclesKo, videoSearchUrl } from '@/domain/muscles'
import type { Exercise } from '@/domain/types'
import { cleanVideoUrl, videoSite } from '@/domain/video'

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

/** 사진이 원래 없는 종목: 비슷한 종목의 사진을 빌려 쓰고, 다른 종목 것으로 바꾸거나 뺄 수 있다 */
function PhotoSource({ ex }: { ex: Exercise }) {
  const [picking, setPicking] = useState(false)
  const [q, setQ] = useState('')
  const source = useLiveQuery(async () => (ex.imageFrom && ex.imageFrom !== 'none' ? ((await db.exercises.get(ex.imageFrom)) ?? null) : null), [ex.imageFrom])
  const found = useLiveQuery(async () => {
    if (!picking || !q.trim()) return []
    const rows = (await db.exercises.toArray()).filter(e => e.id !== ex.id && e.images.length > 0 && !e.imageFrom)
    // 이름이 짧은(검색어에 가까운) 종목부터
    return matchExercises(rows.sort((a, b) => a.name.length - b.name.length), q).slice(0, 8)
  }, [picking, q, ex.id])
  const choose = (id: string | null) => {
    void setExerciseImageFrom(ex.id, id)
    setPicking(false)
    setQ('')
  }
  return (
    <div className="flex flex-col gap-2">
      {source && <p className="text-xs text-muted-foreground">비슷한 종목 「{source.name}」의 사진입니다. 기구 모양이 다를 수 있습니다.</p>}
      {picking ? (
        <>
          <Input type="search" aria-label="사진을 가져올 종목 검색" placeholder="종목 이름 (예: 레그프레스)" value={q} onChange={e => setQ(e.target.value)} className="h-11" autoFocus />
          <ul className="flex flex-col">
            {(found ?? []).map(e => (
              <li key={e.id}>
                <button type="button" onClick={() => choose(e.id)} className="flex min-h-11 w-full items-center gap-3 border-b py-1 text-left text-sm">
                  <img src={exerciseImageUrls(e.images[0])[0]} alt="" crossOrigin="anonymous" className="size-10 shrink-0 rounded-lg bg-muted object-cover" />
                  {e.name}
                </button>
              </li>
            ))}
          </ul>
          {q.trim() && found?.length === 0 && <p className="text-sm text-muted-foreground">찾은 종목이 없습니다.</p>}
          <Button variant="outline" className="h-11" onClick={() => setPicking(false)}>취소</Button>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" onClick={() => setPicking(true)}>{ex.images.length > 0 ? '다른 사진 고르기' : '사진 고르기'}</Button>
          {ex.images.length > 0 && <Button variant="outline" className="h-11" onClick={() => choose(null)}>사진 빼기</Button>}
        </div>
      )}
    </div>
  )
}

/** 자세 영상 열기와, 그 종목의 영상 링크를 직접 넣는 칸 */
function VideoLink({ ex }: { ex: Exercise }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const url = ex.videoUrl ?? EXERCISE_VIDEOS[ex.id]
  const close = () => {
    setDraft(null)
    setError(false)
  }
  const save = async () => {
    const next = cleanVideoUrl(draft ?? '')
    if (!next) return setError(true)
    await updateExercise(ex.id, { videoUrl: next })
    close()
  }
  const clear = async () => {
    await updateExercise(ex.id, { videoUrl: undefined })
    close()
  }
  return (
    <div className="flex flex-col gap-2">
      <a
        href={url ?? videoSearchUrl(`${ex.nameEn ?? ex.name} 운동 자세`)}
        target="_blank"
        rel="noreferrer"
        className="flex h-11 items-center justify-center rounded-lg border text-sm font-semibold text-primary"
      >
        {url ? `자세 영상 보기 (${videoSite(url)})` : '영상 찾기 (유튜브)'}
      </a>
      {draft === null ? (
        <Button variant="outline" className="h-11" onClick={() => setDraft(url ?? '')}>{url ? '영상 링크 바꾸기' : '영상 링크 넣기'}</Button>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={e => {
            e.preventDefault()
            void save()
          }}
        >
          <Input
            aria-label="영상 링크" inputMode="url" autoCapitalize="none" autoComplete="off" placeholder="인스타그램·유튜브 링크 붙여넣기"
            value={draft} onChange={e => { setDraft(e.target.value); setError(false) }} onFocus={e => e.target.select()} className="h-11" autoFocus
          />
          {error && <p role="alert" className="text-sm text-destructive">링크를 찾지 못했습니다. https://로 시작하는 주소를 붙여 넣어 주세요.</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={close}>취소</Button>
            <Button type="submit" className="h-11">저장</Button>
          </div>
          {ex.videoUrl && (
            <Button type="button" variant="outline" className="h-11" onClick={() => void clear()}>
              {EXERCISE_VIDEOS[ex.id] ? '처음 영상으로 되돌리기' : '링크 지우기 (유튜브 검색으로)'}
            </Button>
          )}
        </form>
      )}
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
            <VideoLink key={ex.id} ex={ex} />
            <Link
              to={`/stats?ex=${encodeURIComponent(ex.id)}`}
              onClick={onClose}
              className="flex h-11 items-center justify-center rounded-lg border text-sm font-semibold text-primary"
            >
              추세 보기
            </Link>
            {ex.images.length === 0 && ex.primaryMuscles.length === 0 ? (
              <>
                <p className="text-sm text-muted-foreground">이 종목은 자세 사진과 근육 정보가 없습니다. 비슷한 종목의 사진을 골라 넣을 수 있습니다.</p>
                <PhotoSource ex={ex} />
              </>
            ) : (
              <div className="flex flex-col gap-4">
                {ex.images.length > 0 && <Photos key={ex.images[0]} ex={ex} />}
                {(ex.custom || ex.imageFrom || ex.images.length === 0) && <PhotoSource ex={ex} />}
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
