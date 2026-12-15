import type { PoseFrame, Pt } from '@/domain/form'

/** 관절 추적 엔진 버전. package.json의 @mediapipe/tasks-vision과 같아야 한다 */
const VERSION = '1.2.3'
export const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'

/** 영상 한 장면에서 사람 한 명의 관절 33개를 찾는다 */
export interface PoseDetector {
  detect: (video: HTMLVideoElement, ms: number) => Pt[] | null
  close: () => void
}

/** 처음 쓸 때 엔진(약 10MB)을 받는다. 한 번 받으면 폰에 남는다 */
export async function createDetector(): Promise<PoseDetector> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks(WASM_BASE)
  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
  // 그래픽 가속이 안 되는 폰도 있어 그때는 CPU로
  const landmarker = await make('GPU').catch(() => make('CPU'))
  return {
    detect: (video, ms) => {
      const res = landmarker.detectForVideo(video, ms)
      const lm = res.landmarks[0]
      if (!lm) return null
      const w = video.videoWidth
      const h = video.videoHeight
      return lm.map(p => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 1 }))
    },
    close: () => landmarker.close(),
  }
}

/** 분석하는 영상의 최대 길이 (초) */
export const MAX_SEC = 60

/**
 * 영상을 처음부터 끝까지 fps 간격으로 넘기며 관절을 찾는다.
 * 영상을 재생하지 않고 한 장면씩 옮겨 가므로 폰이 느려도 장면을 건너뛰지 않는다
 */
// 엔진은 영상이 바뀌어도 시각이 계속 커져야 한다. 뒤로 가면 오류가 나므로 지난 영상의 마지막 시각 뒤에서 이어 센다
let lastTs = 0

export async function readFrames(
  video: HTMLVideoElement, detector: PoseDetector,
  opts: { fps?: number; onProgress?: (ratio: number) => void; signal?: AbortSignal } = {},
): Promise<PoseFrame[]> {
  const fps = opts.fps ?? 15
  const duration = Math.min(video.duration || 0, MAX_SEC)
  const frames: PoseFrame[] = []
  const base = lastTs
  for (let k = 0; k * (1 / fps) <= duration; k++) {
    if (opts.signal?.aborted) throw new DOMException('취소', 'AbortError')
    const t = k / fps
    await seek(video, t)
    lastTs = base + Math.round(t * 1000) + 1
    frames.push({ t, pts: detector.detect(video, lastTs) })
    opts.onProgress?.(Math.min(1, t / (duration || 1)))
  }
  return frames
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise(resolve => {
    if (Math.abs(video.currentTime - t) < 1e-3 && video.readyState >= 2) return resolve()
    const done = () => {
      video.removeEventListener('seeked', done)
      resolve()
    }
    video.addEventListener('seeked', done)
    video.currentTime = t
  })
}
