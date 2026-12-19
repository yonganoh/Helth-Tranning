import { ArrowLeft, Camera, Film } from 'lucide-react'
import { holdNativePip } from '@/lib/native'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { analyzeForm, LIFT_NAMES, LIFT_TIPS, type FormReport, type Lift, type PoseFrame, type Status } from '@/domain/form'
import { cn } from '@/lib/utils'
import { createDetector, MAX_SEC, readFrames, type PoseDetector } from './poseRunner'

const LIFTS: Lift[] = ['squat', 'deadlift', 'bench', 'ohp']
const HEIGHT_KEY = 'formHeightCm'
const FPS = 15

const readHeight = () => {
  try {
    const n = Number(localStorage.getItem(HEIGHT_KEY))
    return n >= 120 && n <= 230 ? n : 175
  } catch {
    return 175
  }
}

const STATUS: Record<Status, { label: string; dot: string }> = {
  good: { label: '좋음', dot: 'bg-emerald-500' },
  fix: { label: '고칠 점', dot: 'bg-destructive' },
  note: { label: '참고', dot: 'bg-muted-foreground' },
}

type Phase = { kind: 'idle' } | { kind: 'engine' } | { kind: 'reading'; ratio: number } | { kind: 'done' } | { kind: 'error'; message: string }

/** 엔진은 한 번 만들어 계속 쓴다 (다시 만들면 몇 초 걸린다) */
let detectorPromise: Promise<PoseDetector> | null = null
const getDetector = () => {
  detectorPromise ??= createDetector().catch(e => {
    detectorPromise = null
    throw e
  })
  return detectorPromise
}

export function FormCheckPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const asked = params.get('lift') as Lift | null
  const lift: Lift = asked && LIFTS.includes(asked) ? asked : 'squat'
  const [heightText, setHeightText] = useState(() => String(readHeight()))
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [url, setUrl] = useState<string | null>(null)
  const [frames, setFrames] = useState<PoseFrame[]>([])
  const [report, setReport] = useState<FormReport | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])

  const height = Math.min(230, Math.max(120, Number(heightText) || 175))
  const busy = phase.kind === 'engine' || phase.kind === 'reading'

  const pickLift = (l: Lift) => {
    setParams({ lift: l }, { replace: true })
    // 이미 읽은 영상이 있으면 다시 찍지 않고 판정만 새로 한다
    if (frames.length > 0) setReport(analyzeForm(frames, l, height))
  }

  const onFile = (file: File | undefined) => {
    if (!file) return
    abortRef.current?.abort()
    setReport(null)
    setFrames([])
    setUrl(URL.createObjectURL(file))
    setPhase({ kind: 'engine' })
  }

  // 영상이 화면에 붙으면 읽기 시작한다
  const start = async () => {
    const video = videoRef.current
    if (!video || phase.kind !== 'engine') return
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const detector = await getDetector()
      setPhase({ kind: 'reading', ratio: 0 })
      const read = await readFrames(video, detector, { fps: FPS, signal: ctrl.signal, onProgress: ratio => setPhase({ kind: 'reading', ratio }) })
      setFrames(read)
      setReport(analyzeForm(read, lift, height))
      setPhase({ kind: 'done' })
      video.currentTime = 0
    } catch (e) {
      if ((e as Error).name === 'AbortError') return setPhase({ kind: 'idle' })
      setPhase({ kind: 'error', message: '분석 엔진을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요. (처음 한 번은 인터넷이 필요합니다)' })
    }
  }

  const saveHeight = () => {
    try {
      localStorage.setItem(HEIGHT_KEY, String(height))
    } catch {
      // 저장 못 해도 이번 분석에는 쓴다
    }
    setHeightText(String(height))
    if (frames.length > 0) setReport(analyzeForm(frames, lift, height))
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="뒤로" className="-ml-2 grid size-11 place-items-center rounded-lg text-muted-foreground"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/workout'))}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <h1 className="text-xl font-bold">자세 분석</h1>
      </div>

      <div role="radiogroup" aria-label="종목" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {LIFTS.map(l => (
          <button key={l} type="button" role="radio" aria-checked={l === lift} disabled={busy} onClick={() => pickLift(l)}
            className={cn('h-11 rounded-xl border text-sm font-semibold', l === lift ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}
          >
            {LIFT_NAMES[l]}
          </button>
        ))}
      </div>

      <section className="flex flex-col gap-2 rounded-2xl bg-card p-4 text-sm">
        <p><span className="font-semibold">찍는 법</span> · {LIFT_TIPS[lift]}. {MAX_SEC}초까지, 한 세트를 찍어 주세요.</p>
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-muted-foreground">키</span>
          <Input aria-label="키 (cm)" inputMode="numeric" className="h-10 w-20 text-center" value={heightText}
            onChange={e => setHeightText(e.target.value)} onBlur={saveHeight} />
          <span className="text-muted-foreground">cm · 거리와 속도를 cm, m/s로 바꿀 때 씁니다</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <FileButton label="영상 찍기" icon={<Camera className="size-4" aria-hidden />} capture disabled={busy} onFile={onFile} />
          <FileButton label="앨범에서 고르기" icon={<Film className="size-4" aria-hidden />} disabled={busy} onFile={onFile} />
        </div>
        <p className="text-xs text-muted-foreground">영상은 이 폰 안에서만 분석하고 어디에도 올리지 않습니다. 카메라 한 대로 본 값이라 참고용입니다.</p>
      </section>

      {url && (
        <VideoWithSkeleton videoRef={videoRef} url={url} frames={phase.kind === 'done' ? frames : []} side={report?.side ?? 'left'}
          onReady={() => void start()} hidden={busy} />
      )}

      {phase.kind === 'engine' && <Progress label="분석 엔진 준비 중… (처음 한 번은 조금 걸립니다)" ratio={null} />}
      {phase.kind === 'reading' && (
        <div className="flex flex-col gap-2">
          <Progress label={`영상 읽는 중 ${Math.round(phase.ratio * 100)}%`} ratio={phase.ratio} />
          <Button variant="outline" className="h-11" onClick={() => abortRef.current?.abort()}>그만두기</Button>
        </div>
      )}
      {phase.kind === 'error' && <p role="alert" className="text-sm text-destructive">{phase.message}</p>}

      {report && phase.kind === 'done' && <Report report={report} onSeek={t => videoRef.current && (videoRef.current.currentTime = t)} />}
    </div>
  )
}

function FileButton({ label, icon, capture, disabled, onFile }: { label: string; icon: React.ReactNode; capture?: boolean; disabled: boolean; onFile: (f: File | undefined) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant="outline" className="h-12 gap-2 font-semibold" disabled={disabled} onClick={() => ref.current?.click()}>
        {icon}
        {label}
      </Button>
      <input ref={ref} type="file" accept="video/*" aria-label={label} onClick={holdNativePip} className="hidden" {...(capture ? { capture: 'environment' } : {})}
        onChange={e => {
          onFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </>
  )
}

function Progress({ label, ratio }: { label: string; ratio: number | null }) {
  return (
    <div role="status" className="flex flex-col gap-1.5">
      <span className="text-sm">{label}</span>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full bg-primary transition-[width]', ratio === null && 'w-1/3 animate-pulse')} style={ratio === null ? undefined : { width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}

const BONES: [keyof typeof SIDE_J, keyof typeof SIDE_J][] = [
  ['shoulder', 'elbow'], ['elbow', 'wrist'], ['shoulder', 'hip'], ['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'heel'], ['heel', 'toe'], ['ankle', 'toe'],
]
const SIDE_J = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 }

/** 영상 위에 찾은 관절을 선으로 그린다 */
function VideoWithSkeleton({ videoRef, url, frames, side, onReady, hidden }: {
  videoRef: React.RefObject<HTMLVideoElement | null>; url: string; frames: PoseFrame[]; side: 'left' | 'right'; onReady: () => void; hidden: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || frames.length === 0) return
    let raf = 0
    const draw = () => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const f = frames[Math.min(frames.length - 1, Math.max(0, Math.round(video.currentTime * FPS)))]
      if (!f?.pts) return
      const off = side === 'left' ? 0 : 1
      const pt = (k: keyof typeof SIDE_J) => f.pts![SIDE_J[k] + off]
      const w = Math.max(3, canvas.width / 160)
      ctx.lineWidth = w
      ctx.strokeStyle = '#f97316'
      ctx.lineCap = 'round'
      for (const [a, b] of BONES) {
        ctx.beginPath()
        ctx.moveTo(pt(a).x, pt(a).y)
        ctx.lineTo(pt(b).x, pt(b).y)
        ctx.stroke()
      }
      ctx.fillStyle = '#fff'
      for (const k of Object.keys(SIDE_J) as (keyof typeof SIDE_J)[]) {
        ctx.beginPath()
        ctx.arc(pt(k).x, pt(k).y, w * 1.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    const loop = () => {
      draw()
      if (!video.paused) raf = requestAnimationFrame(loop)
    }
    const onPlay = () => {
      cancelAnimationFrame(raf)
      loop()
    }
    video.addEventListener('play', onPlay)
    video.addEventListener('seeked', draw)
    video.addEventListener('loadeddata', draw)
    draw()
    return () => {
      cancelAnimationFrame(raf)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('seeked', draw)
      video.removeEventListener('loadeddata', draw)
    }
  }, [videoRef, frames, side])

  return (
    <div className={cn('relative overflow-hidden rounded-2xl bg-black', hidden && 'h-0')}>
      <video ref={videoRef} src={url} muted playsInline controls={!hidden} preload="auto" aria-label="분석한 영상"
        className="block max-h-[60dvh] w-full object-contain" onLoadedData={onReady} />
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 m-auto max-h-[60dvh] w-full object-contain" style={{ height: '100%' }} />
    </div>
  )
}

function Report({ report, onSeek }: { report: FormReport; onSeek: (t: number) => void }) {
  const fixes = report.checks.filter(c => c.status === 'fix')
  return (
    <div className="flex flex-col gap-4">
      {report.warnings.map(w => (
        <p key={w} role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{w}</p>
      ))}
      {report.reps.length > 0 && (
        <section aria-label="요약" className="grid grid-cols-3 gap-2 rounded-2xl bg-card p-4 text-center">
          <Stat label="반복" value={`${report.reps.length}회`} />
          <Stat label="평균 점수" value={`${report.score}점`} />
          <Stat label="고칠 점" value={`${fixes.length}개`} />
        </section>
      )}

      {fixes.length > 0 && (
        <section aria-label="고칠 점" className="flex flex-col gap-2 rounded-2xl bg-card p-4">
          <h2 className="font-bold">먼저 고칠 것</h2>
          <ul className="flex flex-col gap-1.5 text-sm">
            {fixes.map(c => (
              <li key={c.id}><span className="font-semibold">{c.name}</span> · {c.tip}</li>
            ))}
          </ul>
        </section>
      )}

      {report.checks.length > 0 && (
        <section aria-label="항목별 결과" className="overflow-hidden rounded-2xl bg-card">
          <h2 className="px-4 pt-4 font-bold">항목별 결과</h2>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="bg-surface-2 text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium">항목</th><th className="px-2 py-2 font-medium">결과</th><th className="px-2 py-2 font-medium">기준</th><th className="w-6 px-2" /></tr>
            </thead>
            <tbody>
              {report.checks.map(c => (
                <tr key={c.id} className="border-t align-top">
                  <td className="px-3 py-2 font-semibold">{c.name}</td>
                  <td className="num px-2 py-2">{c.value}</td>
                  <td className="px-2 py-2 text-muted-foreground">{c.standard}</td>
                  <td className="px-2 py-2.5">
                    <span role="img" aria-label={STATUS[c.status].label} className={cn('block size-2.5 rounded-full', STATUS[c.status].dot)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="flex gap-3 px-4 py-3 text-[11px] text-muted-foreground">
            {(['good', 'fix', 'note'] as Status[]).map(s => (
              <span key={s} className="flex items-center gap-1"><span className={cn('size-2 rounded-full', STATUS[s].dot)} />{STATUS[s].label}</span>
            ))}
          </p>
        </section>
      )}

      {report.reps.length > 0 && (
        <section aria-label="반복별" className="overflow-hidden rounded-2xl bg-card">
          <h2 className="px-4 pt-4 font-bold">반복별</h2>
          <p className="px-4 text-xs text-muted-foreground">줄을 누르면 영상이 그 반복으로 갑니다.</p>
          <table className="mt-2 w-full text-center text-xs">
            <thead className="bg-surface-2 text-muted-foreground">
              <tr><th className="py-2 font-medium">회</th><th className="font-medium">{report.jointName}</th><th className="font-medium">내림</th><th className="font-medium">올림</th><th className="font-medium">속도</th><th className="font-medium">점수</th></tr>
            </thead>
            <tbody>
              {report.reps.map(r => (
                <tr key={r.n} className="num cursor-pointer border-t" onClick={() => onSeek(r.start)} title={r.issues.join(', ')}>
                  <td className="py-2 font-semibold">{r.n}</td>
                  <td>{r.peak}°</td>
                  <td>{r.eccSec === null ? '–' : `${r.eccSec}초`}</td>
                  <td>{r.conSec === null ? '–' : `${r.conSec}초`}</td>
                  <td>{r.conSpeed === null ? '–' : `${r.conSpeed}`}</td>
                  <td className={cn('font-bold', r.score < 70 && 'text-destructive')}>{r.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-[11px] text-muted-foreground">속도는 올릴 때 손목의 평균 속도(m/s)입니다.</p>
        </section>
      )}

      {report.series.length > 0 && (
        <section aria-label="각도 흐름" className="rounded-2xl bg-card p-4">
          <h2 className="font-bold">{report.jointName} 흐름</h2>
          <div className="mt-2 h-40" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={report.series} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 10 }} unit="초" />
                <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
                {report.reps.map(r => <ReferenceArea key={r.n} x1={r.start} x2={r.end} fill="var(--primary)" fillOpacity={0.08} />)}
                <Line dataKey="angle" stroke="var(--primary)" dot={false} strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num text-lg font-bold">{value}</div>
    </div>
  )
}
