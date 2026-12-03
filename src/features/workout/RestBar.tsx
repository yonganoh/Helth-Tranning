import { PictureInPicture2 } from 'lucide-react'
import { formatClock } from '@/domain/rest'

interface Props {
  remaining: number
  done: boolean
  onAdd: (deltaSec: number) => void
  onStop: () => void
  /** 작은 창으로 띄우기. 브라우저가 지원할 때만 */
  onFloat?: () => void
}

const chip = 'h-11 rounded-lg border border-current px-2.5 text-sm font-semibold whitespace-nowrap'

export function RestBar({ remaining, done, onAdd, onStop, onFloat }: Props) {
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
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-foreground p-3 text-background">
      <div className="min-w-0">
        <div className="flex items-center gap-1 text-xs opacity-75">
          휴식 중
          {onFloat && (
            <button type="button" aria-label="작게 띄우기" className="-my-2 grid size-8 place-items-center rounded-full" onClick={onFloat}>
              <PictureInPicture2 className="size-4" aria-hidden />
            </button>
          )}
        </div>
        <div role="timer" aria-live="off" className="num text-4xl font-bold leading-none">{formatClock(remaining)}</div>
      </div>
      <div className="flex gap-1">
        <button type="button" className={chip} onClick={() => onAdd(-10)}>-10초</button>
        <button type="button" className={chip} onClick={() => onAdd(10)}>+10초</button>
        <button type="button" className={chip} onClick={onStop}>건너뛰기</button>
      </div>
    </div>
  )
}
