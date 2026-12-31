import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { requestDriveBackup } from '@/db/driveSync'
import { useActiveSession, useBodyWeightAt, useExercisesMap, useSettings, useStretches } from '@/db/hooks'
import { addItem, addRoutineToSession, usableCount, createSessionOn, lastItemsOfPart, deleteSession, finishSession, getSession, loadPlanItems, moveItem, moveItemTo, planItemsLeft, removeItem, startSession, updateSession } from '@/db/repo'
import { addDays, dateKey, daysBetween, parseDateKey } from '@/domain/date'
import { completedItems, formatVolume, isStaleSession, sessionTotals, workingItems } from '@/domain/session'
import { liftsOf, muscleFocus, pickStretches } from '@/domain/stretch'
import { LIFT_NAMES } from '@/domain/form'
import type { PartId, Routine, Session, SessionItem } from '@/domain/types'
import { keepAwake } from '@/lib/alarm'
import { ExerciseCard } from './ExerciseCard'
import { sessionStore } from './itemsStore'
import { ExerciseSheet } from './ExerciseSheet'
import { PartPicker } from './PartPicker'
import { PlanPage } from './PlanPage'
import { useRestDock } from './RestDock'
import { LoadRoutineButton } from './LoadRoutineButton'
import { SaveRoutineDialog } from './SaveRoutineDialog'
import { StretchList } from './StretchList'
import { useStopwatch } from './useStopwatch'
import { ConditionCard } from './ConditionCard'
import { movedIndex, SortableCard, SortableCards } from './SortableCards'

type View = 'pick' | 'list' | 'finish' | 'discarded'

/** 운동 시간 표시용. 30초마다 다시 그린다 */
/** startedAt이 바뀌면(운동 시간을 고치면) 바로 다시 그린다 */
function useNow(on: boolean, startedAt?: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [on, startedAt])
  return now
}

/** 계획 종목 이름. 셋까지 쓰고 나머지는 "외 n개" */
function planNamesOf(items: SessionItem[], names: (id: string) => string): string {
  const list = items.map(it => names(it.exerciseId))
  return list.length <= 3 ? list.join(' · ') : `${list.slice(0, 3).join(' · ')} 외 ${list.length - 3}개`
}

/** 3분, 1시간 5분 */
const formatElapsed = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000))
  return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간 ${m % 60}분`
}

/** 정수 분만 받는다. 끝난 운동은 1~600분, 하는 중인 운동은 0분(지금 시작)도 된다 */
const validMinutes = (text: string | null, min = 1, max = 600): number | null => {
  const m = Number(text)
  return text && Number.isInteger(m) && m >= min && m <= max ? m : null
}

/** 하는 중인 운동은 오늘 0시보다 앞으로 시작 시각을 옮기지 않는다 (어제 날짜가 되어 지워지지 않게) */
const liveMaxMinutes = (now: number) => Math.min(600, Math.floor((now - parseDateKey(dateKey(now)).getTime()) / 60_000))

/** 처음 펼칠 카드: 아직 안 끝난 세트가 있는 첫 종목 */
const firstOpen = (s: Session, after = -1): number | null => {
  const i = s.items.findIndex((it, k) => k > after && it.sets.some(x => !x.done))
  if (i >= 0) return i
  return after >= 0 ? firstOpen(s) : null
}

const dayLabel = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/** /workout?plan=YYYY-MM-DD 는 계획 화면, 그 밖은 운동 기록 화면 */
export function WorkoutPage() {
  const [params] = useSearchParams()
  const plan = params.get('plan')
  if (plan && /^\d{4}-\d{2}-\d{2}$/.test(plan)) return <PlanPage key={plan} date={plan} />
  return <WorkoutSession />
}

function WorkoutSession() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const editId = params.get('edit')
  const dateParam = params.get('date')
  const live = !editId && !dateParam

  const active = useActiveSession()
  const edited = useLiveQuery(async () => (editId ? ((await getSession(editId)) ?? null) : null), [editId])
  const session: Session | null | undefined = live ? active : edited
  // 고치던 지난 운동이 지워졌으면(뒤로 가기 등) 빈 화면에 남지 않고 달력으로 간다. 여기서 종목을 고르면 오늘 운동에 몰래 들어간다
  const goneEdit = Boolean(editId) && edited === null
  useEffect(() => {
    if (!goneEdit || !editId) return
    let stale = false
    // 화면 값은 잠깐 옛것일 수 있으므로 저장소에서 다시 확인하고 옮긴다
    void getSession(editId).then(s => {
      if (!s && !stale) navigate('/', { replace: true })
    })
    return () => {
      stale = true
    }
  }, [goneEdit, editId, navigate])
  const exercises = useExercisesMap()
  const bodyWeightAt = useBodyWeightAt()

  const [view, setView] = useState<View | null>(null)
  const [part, setPart] = useState<PartId | null>(null)
  const [memo, setMemo] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const settings = useSettings()
  const stretches = useStretches()
  // 준비 스트레칭: 지금 보여 주는 부위, 이번에 건너뛴 부위. 체크한 동작과 이미 한 부위는 운동 기록에서 읽는다
  const [prePart, setPrePart] = useState<PartId | null>(null)
  const [offered, setOffered] = useState<PartId[]>([])
  const dock = useRestDock()
  const stopRest = dock.stop
  // 펼친 카드. undefined면 아직 안 끝난 첫 종목을 펼친다
  const [expanded, setExpanded] = useState<number | null | undefined>(undefined)
  const stopwatch = useStopwatch(`stopwatch:${live ? 'live' : 'edit'}:${session?.id ?? 'none'}`)
  const now = useNow(live && !!session, session?.startedAt)
  const [stretchOpen, setStretchOpen] = useState(false)
  // 오늘 계획 중 아직 운동에 넣지 않은 종목 (지금 하는 운동에서만)
  // 운동 전 스트레칭: 오늘 고른 종목·계획이 없으면 지난번 그 부위 운동에 맞춘다
  const pastOfPart = useLiveQuery(() => (prePart ? lastItemsOfPart(prePart) : Promise.resolve([])), [prePart]) ?? []
  const planLeft = useLiveQuery(() => (live ? planItemsLeft(dateKey(Date.now())) : Promise.resolve([])), [live]) ?? []
  const [afterLoad, setAfterLoad] = useState(false)
  const [addFromPlan, setAddFromPlan] = useState<string[] | null>(null)
  const [durationText, setDurationText] = useState<string | null>(null)
  const [savingRoutine, setSavingRoutine] = useState(false)

  const todayKey = dateKey(Date.now())
  const stale = live && !!session && isStaleSession(session, Date.now())
  const staleHasWork = stale && workingItems(session).length > 0

  // 어제 이전에 시작해 완료한 세트가 없는 운동은 묻지 않고 치운다
  useEffect(() => {
    if (stale && session && !staleHasWork) void deleteSession(session.id)
  }, [stale, staleHasWork, session])

  // 진행 중인 운동이 없으면 남아 있던 휴식 표시를 치운다
  const idle = live && (session === null || stale)
  useEffect(() => {
    if (idle) stopRest()
  }, [idle, stopRest])

  const hasItems = !!session && session.items.length > 0
  useEffect(() => {
    if (!hasItems) return
    void keepAwake(true)
    return () => void keepAwake(false)
  }, [hasItems])

  if (session === undefined) return null

  if (stale && session) {
    if (!staleHasWork) return null
    const when = daysBetween(session.date, todayKey) === 1 ? '어제' : dayLabel(session.date)
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{when} 운동을 저장할까요?</h1>
        <p className="text-sm text-muted-foreground">끝내지 않은 운동이 남아 있습니다. 완료한 세트만 {dayLabel(session.date)} 기록으로 저장합니다.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-12" onClick={() => setConfirmDiscard(true)}>버리기</Button>
          <Button className="h-12" onClick={() => void finishSession(session.id, session.startedAt)}>저장</Button>
        </div>
        <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>이 운동 기록을 버릴까요?</DialogTitle>
              <DialogDescription>완료한 세트도 함께 지워지고 되돌릴 수 없습니다.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setConfirmDiscard(false)}>취소</Button>
              <Button
                variant="destructive"
                className="h-11"
                onClick={() => {
                  setConfirmDiscard(false)
                  void deleteSession(session.id)
                }}
              >
                버리기
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  const current: View = view ?? (hasItems ? 'list' : 'pick')

  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

  // 부위를 고르면, 오늘 운동에서 처음 고른 부위일 때만 준비 스트레칭을 먼저 보여 준다
  const choosePart = (next: PartId) => {
    const hasPre = pickStretches(stretches, [next], 'pre', 4).length > 0
    const alreadyTrained = session?.items.some(it => exercises.get(it.exerciseId)?.part === next) ?? false
    if (live && hasPre && !alreadyTrained && !offered.includes(next)) setPrePart(next)
    else setPart(next)
  }
  const leavePre = () => {
    if (!prePart) return
    setOffered(o => [...o, prePart])
    // 계획을 불러온 뒤의 준비 스트레칭이면 종목 고르기 대신 카드 목록으로 간다
    if (afterLoad) {
      setAfterLoad(false)
      setView('list')
    } else setPart(prePart)
    setPrePart(null)
  }

  const planNames = (items: SessionItem[]) => planNamesOf(items, id => exercises.get(id)?.name ?? '삭제된 종목')

  /** 계획한 종목을 오늘 운동에 넣는다. 처음 넣는 부위면 준비 스트레칭을 한 번 보여 준다 */
  const loadPlan = async (items: SessionItem[]) => {
    if (items.length === 0) return
    const base = session ?? (await startSession(Date.now()))
    const before = new Set(base.items.flatMap(it => exercises.get(it.exerciseId)?.part ?? []))
    await loadPlanItems(base.id, items)
    setExpanded(base.items.length)
    const first = exercises.get(items[0].exerciseId)?.part
    if (first && !before.has(first) && !offered.includes(first) && pickStretches(stretches, [first], 'pre', 4).length > 0) {
      setAfterLoad(true)
      setPrePart(first)
    } else setView('list')
  }
  // 종목을 고르기 전이라도 체크하는 순간 오늘 운동을 만들어 거기에 적는다. 화면을 나가도 남는다
  const togglePre = async (id: string) => {
    const target = session ?? (await startSession(Date.now()))
    await updateSession(target.id, latest => ({ ...latest, stretchPre: toggleIn(latest.stretchPre, id) }))
  }
  const togglePost = (id: string) => {
    if (session) void updateSession(session.id, latest => ({ ...latest, stretchPost: toggleIn(latest.stretchPost, id) }))
  }

  const pickExercise = async (exerciseId: string) => {
    const base = session ?? (dateParam ? await createSessionOn(dateParam) : await startSession(Date.now()))
    const next = await addItem(base.id, exerciseId)
    setPart(null)
    setExpanded(next.items.length - 1)
    setView('list')
    if (dateParam) navigate(`/workout?edit=${base.id}`, { replace: true })
  }

  /** 운동 시간을 m분으로 맞춘다. 하는 중이면 시작 시각을 옮기고(그날 0시보다 앞으로는 안 간다), 끝난 운동이면 끝난 시각을 옮긴다 */
  const saveDuration = (m: number) => {
    setDurationText(null)
    if (!session) return
    if (live) {
      // 자정을 넘긴 운동이면 날짜도 오늘로 옮긴다
      const now = Date.now()
      const startedAt = now - Math.min(m, liveMaxMinutes(now)) * 60_000
      void updateSession(session.id, x => ({ ...x, startedAt, date: dateKey(startedAt) }))
    } else void updateSession(session.id, x => ({ ...x, endedAt: x.startedAt + m * 60_000 }))
  }

  const pickRoutine = async (routine: Routine) => {
    if ((await usableCount(routine)) === 0) {
      setPart(null)
      return
    }
    const base = session ?? (dateParam ? await createSessionOn(dateParam) : await startSession(Date.now()))
    const before = base.items.length
    const trained = new Set(base.items.flatMap(it => exercises.get(it.exerciseId)?.part ?? []))
    const next = await addRoutineToSession(base.id, routine)
    const fromSheet = part !== null
    setPart(null)
    setExpanded(next && next.items.length > before ? before : null)
    if (dateParam) navigate(`/workout?edit=${base.id}`, { replace: true })
    // 첫 화면에서 루틴을 바로 고르면, 처음 하는 부위일 때 준비 스트레칭을 한 번 보여 준다 (부위를 고를 때와 같다)
    const p = routine.part
    if (live && !fromSheet && !trained.has(p) && !offered.includes(p) && pickStretches(stretches, [p], 'pre', 4).length > 0) {
      setAfterLoad(true)
      setPrePart(p)
    } else setView('list')
  }

  const finish = async () => {
    if (!session) return
    stopRest()
    if (memo !== null) await updateSession(session.id, latest => ({ ...latest, memo }))
    const result = await finishSession(session.id, Date.now())
    if (result === 'saved') {
      // 드라이브에 연결돼 있으면 방금 저장한 기록을 올린다. 버튼을 누른 직후라 구글 확인 창이 막히지 않는다
      void requestDriveBackup()
      navigate('/')
    }
    else setView('discarded')
  }

  /** 돌고 있는 스톱워치를 멈추고 잰 시간을 그 줄에 완료로 적는다 */
  const commitStopwatch = () => {
    const stopped = stopwatch.stop()
    if (!stopped || !session) return null
    void updateSession(session.id, latest => ({
      ...latest,
      items: latest.items.map((it, i) =>
        i === stopped.item ? { ...it, sets: it.sets.map((x, k) => (k === stopped.index ? { ...x, sec: stopped.sec, done: true } : x)) } : it,
      ),
    }))
    return stopped
  }

  const move = async (i: number, dir: 1 | -1) => {
    if (!session) return
    const j = i + dir
    if (j < 0 || j >= session.items.length) return
    await moveItem(session.id, i, dir)
    const swap = (k: number) => (k === i ? j : k === j ? i : k)
    stopwatch.remap(swap)
    if (live) dock.remapSource(swap)
    // 펼친 카드는 옮긴 뒤에도 같은 종목을 펼친다
    const opened = expanded === undefined ? firstOpen(session) : expanded
    setExpanded(opened === null ? null : swap(opened))
  }

  /** 길게 눌러 끌어서 from 자리의 종목을 to 자리로 */
  const moveTo = async (from: number, to: number) => {
    if (!session) return
    await moveItemTo(sessionStore(session), from, to)
    const map = (k: number) => movedIndex(k, from, to)
    stopwatch.remap(map)
    if (live) dock.remapSource(map)
    const opened = expanded === undefined ? firstOpen(session) : expanded
    setExpanded(opened === null ? null : map(opened))
  }

  const remove = async (i: number) => {
    if (!session) return
    // 끝난 운동을 고치다 마지막 종목까지 지우면 그 날 기록을 통째로 지운다
    if (!live && session.items.length <= 1) {
      await deleteSession(session.id)
      navigate('/')
      return
    }
    await removeItem(session.id, i)
    const shift = (k: number) => (k === i ? null : k > i ? k - 1 : k)
    stopwatch.remap(shift)
    if (live) dock.remapSource(shift)
    const opened = expanded === undefined ? firstOpen(session) : expanded
    // 펼친 종목을 지웠으면 남은 것 중 처음 펼칠 종목으로 돌아간다
    setExpanded(opened === null ? null : (shift(opened) ?? undefined))
    if (session.items.length <= 1) setView('pick')
  }

  const doneParts = session
    ? [...new Set(completedItems(session).flatMap(it => exercises.get(it.exerciseId)?.part ?? []))]
    : []
  // 그날 끝낸 종목의 근육에 맞춘다. 메인 종목의 근육이 먼저다
  const postStretches = pickStretches(stretches, doneParts, 'post', 3, session ? muscleFocus(completedItems(session), exercises) : undefined)
  /** 그 부위 종목만의 근육. 다른 부위 근육 동작이 섞이지 않게 한다 */
  const ofPart = (items: SessionItem[], part: PartId) => items.filter(it => exercises.get(it.exerciseId)?.part === part)
  /** 준비 스트레칭의 기준: 오늘 넣은 종목 → 오늘 계획 → 지난번 그 부위 운동 */
  const preBasis = (part: PartId): { items: SessionItem[]; from: 'today' | 'plan' | 'past' | null } => {
    const today = ofPart(session?.items ?? [], part)
    if (today.length > 0) return { items: today, from: 'today' }
    const planned = ofPart(planLeft, part)
    if (planned.length > 0) return { items: planned, from: 'plan' }
    return pastOfPart.length > 0 ? { items: pastOfPart, from: 'past' } : { items: [], from: null }
  }
  const focusFor = (part: PartId) => muscleFocus(preBasis(part).items, exercises)
  const liftsFor = (part: PartId) => liftsOf(preBasis(part).items, exercises)

  if (prePart) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{settings.partNames[prePart]} 준비 스트레칭</h1>
        <p className="text-sm text-muted-foreground">한 동작만 체크하세요. 이름을 누르면 사진과 타이머가 뜹니다. 건너뛰어도 됩니다.</p>
        {(() => {
          const basis = preBasis(prePart)
          if (!basis.from) return null
          const main = basis.items.find(it => it.main)
          const mainName = main ? exercises.get(main.exerciseId)?.name : undefined
          const label = { today: '오늘 고른 종목', plan: '오늘 계획', past: `지난 ${settings.partNames[prePart]} 운동` }[basis.from]
          const lifts = liftsFor(prePart)
          if (lifts.length > 0) {
            return (
              <p className="text-xs text-muted-foreground">
                {label}의 {lifts.map(l => LIFT_NAMES[l]).join('·')}에 맞춰 골랐습니다. 폼롤러 → 가동성 → 활성화 순서로 5~7분 하세요.
              </p>
            )
          }
          return <p className="text-xs text-muted-foreground">{label}{mainName ? `(메인 ${mainName})` : ''}에 맞춰 골랐습니다.</p>
        })()}
        <StretchList
          stretches={pickStretches(stretches, [prePart], 'pre', 4, focusFor(prePart), liftsFor(prePart))}
          checked={session?.stretchPre ?? []}
          onToggle={id => void togglePre(id)}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-12" onClick={leavePre}>건너뛰기</Button>
          <Button className="h-12 font-semibold" onClick={leavePre}>종목 고르기</Button>
        </div>
      </div>
    )
  }

  if (current === 'discarded') {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">운동</h1>
        <p className="text-sm">완료한 세트가 없어 저장하지 않았습니다.</p>
        <Button asChild variant="outline" className="h-12"><Link to="/">달력으로</Link></Button>
      </div>
    )
  }

  if (current === 'finish' && session) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">운동 끝내기</h1>
        <p className="text-sm text-muted-foreground">완료 표시한 세트만 저장합니다.</p>
        {postStretches.length > 0 && (
          <section aria-label="마무리 스트레칭" className="flex flex-col gap-1 rounded-2xl bg-muted p-4">
            <h2 className="text-sm font-semibold">마무리 스트레칭</h2>
            <p className="text-xs text-muted-foreground">한 동작만 체크하세요. 이름을 누르면 사진과 타이머가 뜹니다.</p>
            <StretchList stretches={postStretches} checked={session.stretchPost} onToggle={togglePost} />
          </section>
        )}
        <textarea
          aria-label="운동 메모"
          placeholder="오늘 운동 메모 (선택)"
          value={memo ?? session.memo}
          onChange={e => setMemo(e.target.value)}
          className="min-h-24 rounded-xl border bg-transparent p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button className="h-14 text-base font-bold" onClick={() => void finish()}>저장하고 달력 보기</Button>
        <Button variant="outline" className="h-12" onClick={() => setView('list')}>돌아가기</Button>
      </div>
    )
  }

  if (current === 'list' && session && hasItems) {
    const totals = sessionTotals(session.items, exercises, bodyWeightAt(session.date))
    const minutes = live ? now - session.startedAt : (session.endedAt ?? session.startedAt) - session.startedAt
    const open = expanded === undefined ? firstOpen(session) : expanded
    return (
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{live ? '운동 중' : `${dayLabel(session.date)} 기록`}</h1>
          <Button aria-label="종목 추가" className="h-11 font-semibold" onClick={() => setView('pick')}>
            <Plus className="size-4" aria-hidden />
            종목
          </Button>
        </div>
        <dl aria-label="오늘 요약" className="grid grid-cols-3 gap-2 rounded-2xl bg-muted p-3 text-center">
          <div>
            <dt className="text-[11px] text-muted-foreground">운동 시간</dt>
            <dd className="num text-base font-bold">
              {live || session.endedAt !== null ? (
                <button
                  type="button"
                  aria-label={`운동 시간 ${formatElapsed(minutes)} 고치기`}
                  className="underline decoration-dotted underline-offset-4"
                  onClick={() => setDurationText(String(live ? Math.min(liveMaxMinutes(Date.now()), Math.floor(minutes / 60_000)) : Math.max(1, Math.round(minutes / 60_000))))}
                >
                  {formatElapsed(minutes)}
                </button>
              ) : (
                formatElapsed(minutes)
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">완료 세트</dt>
            <dd className="num text-base font-bold">{totals.done}/{totals.total}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">볼륨</dt>
            <dd className="num text-base font-bold">{formatVolume(totals.volume)}</dd>
          </div>
        </dl>
        {live && <ConditionCard date={todayKey} />}
        <Dialog open={durationText !== null} onOpenChange={open => !open && setDurationText(null)}>
          <DialogContent>
            <DialogHeader className="text-left">
              <DialogTitle>운동 시간 고치기</DialogTitle>
              <DialogDescription>
                {live
                  ? '지금까지 한 시간을 맞춥니다. 계획만 적다가 이제 시작한다면 「지금부터 다시 재기」를 누르세요.'
                  : '시작 시각은 그대로 두고 끝난 시각을 맞춥니다.'}
              </DialogDescription>
            </DialogHeader>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="number"
                inputMode="numeric"
                min={live ? 0 : 1}
                max={live ? liveMaxMinutes(Date.now()) : 600}
                aria-label="운동 시간 (분)"
                value={durationText ?? ''}
                onChange={e => setDurationText(e.target.value)}
                className="num h-12 w-28 rounded-xl border bg-transparent px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              분
              {live && <span className="text-xs text-muted-foreground">최대 {liveMaxMinutes(Date.now())}분</span>}
            </label>
            {live && (
              <Button variant="outline" className="h-11" onClick={() => saveDuration(0)}>지금부터 다시 재기</Button>
            )}
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setDurationText(null)}>취소</Button>
              <Button
                className="h-11"
                disabled={validMinutes(durationText, live ? 0 : 1, live ? liveMaxMinutes(Date.now()) : 600) === null}
                onClick={() => {
                  const m = validMinutes(durationText, live ? 0 : 1, live ? liveMaxMinutes(Date.now()) : 600)
                  if (m !== null) saveDuration(m)
                }}
              >
                저장
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* 팝업 화면처럼 창이 작아도 휴식 시간이 늘 보이게 맨 위에 붙여 둔다 */}
        {live && dock.bar && <div className="sticky top-0 z-20 -mx-1 rounded-2xl bg-background/80 px-1 pt-1 backdrop-blur">{dock.bar}</div>}
        {live && planLeft.length > 0 && (
          <Button variant="outline" className="h-11" onClick={() => setAddFromPlan([])}>계획에서 종목 더하기</Button>
        )}
        <Dialog open={addFromPlan !== null} onOpenChange={open => !open && setAddFromPlan(null)}>
          <DialogContent>
            <DialogHeader className="text-left">
              <DialogTitle>계획에서 종목 더하기</DialogTitle>
              <DialogDescription>오늘 계획 중 아직 하지 않은 종목입니다. 더할 것을 고르세요.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              {planLeft.map(it => {
                const on = addFromPlan?.includes(it.exerciseId) ?? false
                return (
                  <Button
                    key={it.exerciseId}
                    variant={on ? 'default' : 'outline'}
                    aria-pressed={on}
                    className="h-12 justify-start"
                    onClick={() => setAddFromPlan(list => (list ? toggleIn(list, it.exerciseId) : list))}
                  >
                    {exercises.get(it.exerciseId)?.name ?? '삭제된 종목'}
                  </Button>
                )
              })}
            </div>
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setAddFromPlan(null)}>취소</Button>
              <Button
                className="h-11"
                disabled={!addFromPlan?.length}
                onClick={() => {
                  const chosen = planLeft.filter(it => addFromPlan?.includes(it.exerciseId))
                  setAddFromPlan(null)
                  void loadPlan(chosen)
                }}
              >
                더하기
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {(() => {
          // 오늘 고른 종목의 부위. 아직 세트를 안 했어도 넣는다
          const parts = [...new Set(session.items.flatMap(it => exercises.get(it.exerciseId)?.part ?? []))]
          const focus = muscleFocus(session.items, exercises)
          const pre = pickStretches(stretches, parts, 'pre', 4, focus, liftsOf(session.items, exercises))
          const post = pickStretches(stretches, parts, 'post', 3, focus)
          if (pre.length + post.length === 0) return null
          return (
            <section aria-label="스트레칭" className="flex flex-col gap-3 rounded-2xl border p-3">
              <button
                type="button"
                aria-label={stretchOpen ? '스트레칭 접기' : '스트레칭 펼치기'}
                aria-expanded={stretchOpen}
                onClick={() => setStretchOpen(o => !o)}
                className="flex min-h-11 items-center justify-between gap-2 text-left"
              >
                <span className="flex flex-col">
                  <span className="text-base font-bold">스트레칭</span>
                  <span className="num text-xs text-muted-foreground">준비 {session.stretchPre.length} · 마무리 {session.stretchPost.length}</span>
                </span>
                {stretchOpen ? <ChevronUp className="size-5 text-muted-foreground" aria-hidden /> : <ChevronDown className="size-5 text-muted-foreground" aria-hidden />}
              </button>
              {stretchOpen && (
                <>
                  <p className="text-xs text-muted-foreground">이름을 누르면 사진과 타이머가 뜹니다.</p>
                  {pre.length > 0 && (
                    <div role="group" aria-label="준비 스트레칭" className="flex flex-col gap-1">
                      <h3 className="text-sm font-semibold">준비 (운동 전)</h3>
                      <StretchList stretches={pre} checked={session.stretchPre} onToggle={id => void togglePre(id)} />
                    </div>
                  )}
                  {post.length > 0 && (
                    <div role="group" aria-label="마무리 스트레칭" className="flex flex-col gap-1">
                      <h3 className="text-sm font-semibold">마무리 (운동 후)</h3>
                      <StretchList stretches={post} checked={session.stretchPost} onToggle={togglePost} />
                    </div>
                  )}
                </>
              )}
            </section>
          )
        })()}
        <SortableCards ids={session.items.map((it, i) => `${i}:${it.exerciseId}`)} onMove={(from, to) => void moveTo(from, to)}>
        {session.items.map((it, i) => (
          <SortableCard key={`${session.id}-${i}-${it.exerciseId}`} id={`${i}:${it.exerciseId}`}>
          {handle => (
          <ExerciseCard
            dragHandle={handle}
            store={sessionStore(session)}
            date={session.date}
            itemIndex={i}
            fromRoutine={Boolean(session.routineSources?.[it.exerciseId])}
            mode={live ? 'live' : 'edit'}
            expanded={open === i}
            onExpand={o => setExpanded(o ? i : null)}
            stopwatch={stopwatch}
            commitStopwatch={commitStopwatch}
            onRestStart={dock.start}
            onRestStop={dock.stop}
            restSource={live && dock.source?.item === i ? dock.source : null}
            onRestRetarget={dock.retarget}
            onRestSetMoved={dock.remapSetSource}
            onAllDone={() => {
              // 다 한 종목은 접고 아직 남은 다음 종목을 펼친다. 남은 종목이 없으면 그대로 둔다
              const next = firstOpen({ ...session, items: session.items.map((x, k) => (k === i ? { ...x, sets: x.sets.map(y => ({ ...y, done: true })) } : x)) }, i)
              setExpanded(next ?? i)
            }}
            onOpen={k => setExpanded(k)}
            onMove={dir => void move(i, dir)}
            onRemove={() => void remove(i)}
            isFirst={i === 0}
            isLast={i === session.items.length - 1}
          />
          )}
          </SortableCard>
        ))}
        </SortableCards>
        <div className="grid grid-cols-2 gap-2 [&>*:only-child]:col-span-2">
          <LoadRoutineButton onPick={r => void pickRoutine(r)} />
          <Button variant="outline" className="h-12" onClick={() => setSavingRoutine(true)}>루틴으로 저장</Button>
        </div>
        <SaveRoutineDialog items={session.items} open={savingRoutine} onOpenChange={setSavingRoutine} />
        <Button
          variant="outline"
          className="h-12 font-semibold"
          onClick={() => {
            commitStopwatch()
            setView('finish')
          }}
        >
          운동 끝내기
        </Button>
      </div>
    )
  }

  const heading = dateParam ? `${dayLabel(dateParam)} 기록 추가` : !live && session ? `${dayLabel(session.date)} 기록` : '어느 부위를 할까요?'
  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">{heading}</h1>
      {live && dock.bar}
      {live && <ConditionCard date={todayKey} />}
      {live && !hasItems && planLeft.length > 0 && (
        <section aria-label="오늘 계획" className="flex flex-col gap-2 rounded-2xl border border-primary/40 p-4">
          <h2 className="text-sm font-semibold">오늘 계획</h2>
          <p className="text-sm">{planNames(planLeft)}</p>
          <Button className="h-12 font-semibold" onClick={() => void loadPlan(planLeft)}>오늘 계획 불러오기</Button>
          <p className="text-xs text-muted-foreground">불러온 뒤에도 마음대로 고칠 수 있습니다. 아래에서 부위를 골라 따로 시작해도 됩니다.</p>
        </section>
      )}
      <LoadRoutineButton onPick={r => void pickRoutine(r)} />
      <PartPicker onPick={choosePart} />
      {live && (
        <Button asChild variant="outline" className="h-11">
          <Link to={`/workout?plan=${addDays(todayKey, 1)}`}>내일 계획 세우기</Link>
        </Button>
      )}
      {hasItems && (
        <Button variant="outline" className="h-12 font-semibold" onClick={() => setView('list')}>돌아가기</Button>
      )}
      {part && <ExerciseSheet part={part} open onOpenChange={open => !open && setPart(null)} onPick={id => void pickExercise(id)} onPickRoutine={r => void pickRoutine(r)} />}
    </div>
  )
}
