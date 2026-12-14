import { Check, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useSettings } from '@/db/hooks'
import { updateStretch } from '@/db/repo'
import { exerciseImageUrls, MUSCLE_KO, videoSearchUrl } from '@/domain/muscles'
import { formatClock, MIN_REST_SEC, remainingSec } from '@/domain/rest'
import type { Stretch, StretchKind } from '@/domain/types'
import { keepAwake, playBeep, primeAudio, vibrate } from '@/lib/alarm'
import { cn } from '@/lib/utils'

const KIND_NAMES: Record<StretchKind, string> = { roll: '폼롤러', mobility: '가동성', activation: '활성화' }

/** 목록 둘째 줄: 운동 전 루틴의 역할, 그다음 늘려 주는 근육 */
function subtitle(s: Stretch): string {
  const muscles = (s.muscles ?? []).slice(0, 3).map(m => MUSCLE_KO[m] ?? m)
  return [...(s.kind ? [KIND_NAMES[s.kind]] : []), ...muscles].join(' · ')
}

function Photos({ stretch }: { stretch: Stretch }) {
  const [attempt, setAttempt] = useState(0)
  if (stretch.images.length === 0) return null
  if (attempt >= 2) {
    return <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">사진을 불러오지 못했습니다. 인터넷 연결을 확인하세요.</p>
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {stretch.images.slice(0, 2).map((path, i) => (
        <img
          key={path}
          src={exerciseImageUrls(path)[attempt]}
          alt={`${stretch.name} 자세 ${i + 1}`}
          crossOrigin="anonymous"
          onError={() => setAttempt(n => Math.max(n, attempt + 1))}
          className="aspect-[4/3] w-full rounded-xl bg-muted object-cover"
        />
      ))}
    </div>
  )
}

function StretchTimer({ stretch, onDone, onClose }: { stretch: Stretch; onDone: () => void; onClose: () => void }) {
  const settings = useSettings()
  const [sec, setSec] = useState(stretch.sec)
  const [endAt, setEndAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const fired = useRef(false)

  useEffect(() => {
    if (endAt === null) return
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [endAt])

  // 멈춤을 누르면 남은 시간을 기억해 두었다가 이어서 센다
  const [paused, setPaused] = useState<number | null>(null)

  // 타이머 창이 떠 있는 동안에는 화면이 꺼지지 않게 한다 (꺼지면 알림이 늦는다)
  useEffect(() => {
    void keepAwake(true)
    return () => void keepAwake(false)
  }, [])

  const remaining = endAt === null ? (paused ?? sec) : remainingSec(endAt, now)
  const finished = endAt !== null && remaining === 0

  useEffect(() => {
    if (!finished || fired.current) return
    fired.current = true
    if (settings.sound) playBeep()
    if (settings.vibrate) vibrate()
    onDone()
  }, [finished, settings.sound, settings.vibrate, onDone])

  const change = (delta: number) => {
    const next = Math.max(MIN_REST_SEC, sec + delta)
    setSec(next)
    void updateStretch(stretch.id, { sec: next })
  }
  const step = 'grid size-11 place-items-center rounded-lg bg-muted disabled:opacity-40'

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>{stretch.name}</DialogTitle>
          <DialogDescription>{stretch.nameEn ?? '직접 만든 스트레칭'}</DialogDescription>
        </DialogHeader>
        <Photos stretch={stretch} />
        {stretch.cue && <p className="text-sm">{stretch.cue}</p>}
        <a
          href={videoSearchUrl(`${stretch.nameEn ?? stretch.name} stretch 스트레칭`)}
          target="_blank"
          rel="noreferrer"
          className="flex h-11 items-center justify-center rounded-lg border text-sm font-semibold text-primary"
        >
          영상 찾기 (유튜브)
        </a>
        {stretch.reps ? (
          <>
            <p className="num text-center text-3xl font-bold">{stretch.reps}</p>
            <Button
              className="h-12 text-base font-bold"
              onClick={() => {
                onDone()
                onClose()
              }}
            >
              했어요
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-4">
              <button type="button" aria-label="시간 줄이기" className={step} disabled={endAt !== null || paused !== null} onClick={() => change(-10)}>
                <Minus className="size-4" aria-hidden />
              </button>
              <div role="timer" aria-live="off" className="num w-28 text-center text-5xl font-bold">{formatClock(remaining)}</div>
              <button type="button" aria-label="시간 늘리기" className={step} disabled={endAt !== null || paused !== null} onClick={() => change(10)}>
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
            {finished ? (
              <>
                <p className="text-center text-sm font-semibold text-ok">끝났습니다. 완료로 표시했습니다.</p>
                <Button className="h-12" onClick={onClose}>닫기</Button>
              </>
            ) : endAt === null ? (
              <Button
                className="h-12 text-base font-bold"
                onClick={() => {
                  primeAudio()
                  fired.current = false
                  setNow(Date.now())
                  setEndAt(Date.now() + (paused ?? sec) * 1000)
                  setPaused(null)
                }}
              >
                {paused === null ? '시작' : '계속'}
              </Button>
            ) : (
              <Button
                variant="outline"
                className="h-12"
                onClick={() => {
                  setPaused(remaining)
                  setEndAt(null)
                }}
              >
                멈춤
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface Props {
  stretches: Stretch[]
  checked: string[]
  onToggle: (id: string) => void
}

/** 체크가 기본이고, 동작 이름을 누르면 사진과 타이머가 뜬다 */
export function StretchList({ stretches, checked, onToggle }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const open = stretches.find(s => s.id === openId)
  return (
    <>
      <ul className="flex flex-col">
        {stretches.map(s => {
          const done = checked.includes(s.id)
          return (
            <li key={s.id} className="flex items-center gap-2 border-b py-1">
              <button
                type="button"
                aria-label={`${s.name} 완료`}
                aria-pressed={done}
                onClick={() => onToggle(s.id)}
                className={cn('grid size-11 shrink-0 place-items-center rounded-xl border-2', done ? 'border-ok bg-ok text-white' : 'text-transparent')}
              >
                <Check className="size-5" aria-hidden />
              </button>
              <button type="button" onClick={() => setOpenId(s.id)} className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 text-left">
                <span className={cn('min-w-0', done && 'text-muted-foreground')}>
                  <span className="block">{s.name}</span>
                  {subtitle(s) && <span className="block truncate text-xs text-muted-foreground">{subtitle(s)}</span>}
                </span>{' '}
                <span className="num shrink-0 text-right text-sm text-muted-foreground">{s.reps ?? `${s.sec}초`}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {open && (
        <StretchTimer
          key={open.id}
          stretch={open}
          onDone={() => !checked.includes(open.id) && onToggle(open.id)}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  )
}
