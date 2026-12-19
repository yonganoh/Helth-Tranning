import { PictureInPicture2 } from 'lucide-react'
import { formatClock } from '@/domain/rest'

interface Props {
  remaining: number
  done: boolean
  onAdd: (deltaSec: number) => void
  onStop: () => void
  /** 작은 창으로 띄우기. 브라우저가 지원할 때만 */
  onFloat?: () => void
  /** 앱을 내려도 남은 시간을 알림으로 보이게 켜기. 아직 안 켰을 때만 */
  onEnableNotice?: () => void
  /** 알림 권한이 막혀 있음 */
  noticeBlocked?: boolean
}

const chip = 'h-11 rounded-lg border border-current px-2.5 text-sm font-semibold whitespace-nowrap'

export function RestBar({ remaining, done, onAdd, onStop, onFloat, onEnableNotice, noticeBlocked }: Props) {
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
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-foreground p-3 text-background">
      <div className="shrink-0">
        <div className="flex items-center gap-1 text-xs whitespace-nowrap opacity-75">
          휴식 중
          {onFloat && (
            <button type="button" aria-label="작게 띄우기" className="-my-2 grid size-8 place-items-center rounded-full" onClick={onFloat}>
              <PictureInPicture2 className="size-4" aria-hidden />
            </button>
          )}
        </div>
        <div role="timer" aria-live="off" className="num text-4xl font-bold leading-none">{formatClock(remaining)}</div>
      </div>
      <div className="ml-auto flex gap-1">
        <button type="button" className={chip} onClick={() => onAdd(-10)}>-10초</button>
        <button type="button" className={chip} onClick={() => onAdd(10)}>+10초</button>
        <button type="button" className={chip} onClick={onStop}>건너뛰기</button>
      </div>
      {onEnableNotice && (
        <button type="button" onClick={onEnableNotice} className="h-10 w-full rounded-lg bg-background/15 text-sm font-semibold">
          앱을 내려도 남은 시간 보기 (알림 허용)
        </button>
      )}
      {noticeBlocked && <p className="w-full text-xs opacity-75">알림이 막혀 있습니다. 휴대폰 설정 → 앱 → 운동 기록 → 알림을 켜 주세요.</p>}
    </div>
  )
}
