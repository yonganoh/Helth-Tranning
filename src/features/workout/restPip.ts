import { useCallback, useEffect, useRef } from 'react'
import { formatClock } from '@/domain/rest'

interface RestView {
  remaining: number
  done: boolean
}

const W = 320
const H = 180

/** 작은 창에 그릴 휴식 화면. 대시보드처럼 짙은 바탕에 주황 강조 */
function draw(ctx: CanvasRenderingContext2D, view: RestView | null) {
  ctx.fillStyle = view?.done ? '#3a8a5c' : '#231f1e'
  ctx.fillRect(0, 0, W, H)
  ctx.textAlign = 'center'
  ctx.fillStyle = view?.done ? '#ffffff' : '#a69c90'
  ctx.font = '600 22px system-ui, sans-serif'
  ctx.fillText(view?.done ? '휴식 끝' : '휴식 중', W / 2, 46)
  ctx.fillStyle = view?.done ? '#ffffff' : '#f3eee6'
  ctx.font = '800 84px system-ui, sans-serif'
  ctx.fillText(view?.done ? '다음 세트' : formatClock(view?.remaining ?? 0), W / 2, view?.done ? 125 : 135)
  if (view && !view.done) {
    ctx.fillStyle = '#e86a38'
    ctx.fillRect(0, H - 8, W, 8)
  }
}

const supported = () =>
  typeof document !== 'undefined' &&
  Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled) &&
  typeof HTMLCanvasElement !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype

/**
 * 휴식 시간을 작은 창(화면 속 화면)으로 띄운다. 다른 앱을 써도 화면에 떠 있다.
 * 휴식 중에는 그림을 영상으로 계속 돌려 두어, 브라우저가 지원하면 앱을 내릴 때 자동으로 뜨게 한다.
 * 휴식이 끝나고 닫히면(view가 null) 작은 창도 닫는다.
 */
export function useRestPip(view: RestView | null) {
  const viewRef = useRef(view)
  viewRef.current = view
  const parts = useRef<{ video: HTMLVideoElement; canvas: HTMLCanvasElement; timer: number } | null>(null)
  const active = view !== null
  const ok = supported()

  const ensure = useCallback(() => {
    if (parts.current) return parts.current
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    draw(ctx, viewRef.current)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(4)
    // 숨겨 둔 영상도 화면 밖에 두어야 일부 브라우저가 재생을 멈추지 않는다
    Object.assign(video.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', left: '0', top: '0' })
    document.body.appendChild(video)
    const timer = window.setInterval(() => draw(ctx, viewRef.current), 250)
    parts.current = { video, canvas, timer }
    return parts.current
  }, [])

  // 휴식이 시작되면 영상을 돌려 두고, 브라우저가 지원하면 앱을 내릴 때 자동으로 작은 창을 띄우게 한다
  useEffect(() => {
    if (!ok || !active) return
    const p = ensure()
    if (!p) return
    void p.video.play().catch(() => {})
    try {
      navigator.mediaSession?.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => {
        void p.video.requestPictureInPicture().catch(() => {})
      })
    } catch {
      // 자동 작은 창을 지원하지 않는 브라우저
    }
  }, [ok, active, ensure])

  const teardown = useCallback(() => {
    const p = parts.current
    if (!p) return
    parts.current = null
    try {
      navigator.mediaSession?.setActionHandler('enterpictureinpicture' as MediaSessionAction, null)
    } catch {
      // 지원하지 않음
    }
    if (document.pictureInPictureElement === p.video) void document.exitPictureInPicture().catch(() => {})
    window.clearInterval(p.timer)
    p.video.pause()
    p.video.srcObject = null
    p.video.remove()
  }, [])

  // 휴식이 끝나 닫히면 정리한다
  useEffect(() => {
    if (!active) teardown()
  }, [active, teardown])
  // 화면을 떠나도 정리한다
  useEffect(() => teardown, [teardown])

  const open = useCallback(() => {
    const p = ensure()
    if (!p) return
    // 버튼을 누른 순간에 열어야 브라우저가 허락한다
    void p.video
      .play()
      .then(() => p.video.requestPictureInPicture())
      .catch(() => {})
  }, [ensure])

  return { supported: ok, open }
}
