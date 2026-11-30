import { formatClock } from '@/domain/rest'

interface Props {
  remaining: number
  done: boolean
  onAdd: (deltaSec: number) => void
  onStop: () => void
}

const chip = 'h-10 rounded-lg border border-current px-3 text-sm font-semibold whitespace-nowrap'

export function RestBar({ remaining, done, onAdd, onStop }: Props) {
  if (done) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ok p-4 text-white">
        <div>
          <div className="text-xs opacity-80">휴식 끝</div>
          <div className="text-2xl font-bold">다음 세트</div>
        </div>
        <button type="button" className={chip} onClick={onStop}>닫기</button>
      </div>
    )
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-foreground p-4 text-background">
      <div>
        <div className="text-xs opacity-75">휴식 중</div>
        <div role="timer" aria-live="off" className="num text-4xl font-bold leading-none">{formatClock(remaining)}</div>
      </div>
      <div className="flex gap-1.5">
        <button type="button" className={chip} onClick={() => onAdd(-10)}>-10초</button>
        <button type="button" className={chip} onClick={() => onAdd(10)}>+10초</button>
        <button type="button" className={chip} onClick={onStop}>건너뛰기</button>
      </div>
    </div>
  )
}
