import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { requestDriveBackup } from '@/db/driveSync'
import { useActiveSession, useExercisesMap, useSettings, useStretches } from '@/db/hooks'
import { addItem, createSessionOn, deleteSession, finishSession, getSession, startSession, updateSession } from '@/db/repo'
import { dateKey, daysBetween, parseDateKey } from '@/domain/date'
import { completedItems, isStaleSession, workingItems } from '@/domain/session'
import { pickStretches } from '@/domain/stretch'
import type { PartId, Session } from '@/domain/types'
import { ExerciseSheet } from './ExerciseSheet'
import { LogView } from './LogView'
import { PartPicker } from './PartPicker'
import { useRestDock } from './RestDock'
import { StretchList } from './StretchList'

type View = { kind: 'pick' } | { kind: 'log'; index: number } | { kind: 'finish' } | { kind: 'discarded' }

const dayLabel = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

export function WorkoutPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const editId = params.get('edit')
  const dateParam = params.get('date')
  const live = !editId && !dateParam

  const active = useActiveSession()
  const edited = useLiveQuery(async () => (editId ? ((await getSession(editId)) ?? null) : null), [editId])
  const session: Session | null | undefined = live ? active : edited
  const exercises = useExercisesMap()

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

  const current: View =
    view ?? (live && session && session.items.length > 0 ? { kind: 'log', index: session.items.length - 1 } : { kind: 'pick' })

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
    setPart(prePart)
    setPrePart(null)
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
    setView({ kind: 'log', index: next.items.length - 1 })
    if (dateParam) navigate(`/workout?edit=${base.id}`, { replace: true })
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
    else setView({ kind: 'discarded' })
  }

  const doneParts = session
    ? [...new Set(completedItems(session).flatMap(it => exercises.get(it.exerciseId)?.part ?? []))]
    : []
  const postStretches = pickStretches(stretches, doneParts, 'post', 3)

  if (prePart) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{settings.partNames[prePart]} 준비 스트레칭</h1>
        <p className="text-sm text-muted-foreground">한 동작만 체크하세요. 이름을 누르면 사진과 타이머가 뜹니다. 건너뛰어도 됩니다.</p>
        <StretchList stretches={pickStretches(stretches, [prePart], 'pre', 4)} checked={session?.stretchPre ?? []} onToggle={id => void togglePre(id)} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-12" onClick={leavePre}>건너뛰기</Button>
          <Button className="h-12 font-semibold" onClick={leavePre}>종목 고르기</Button>
        </div>
      </div>
    )
  }

  if (current.kind === 'discarded') {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">운동</h1>
        <p className="text-sm">완료한 세트가 없어 저장하지 않았습니다.</p>
        <Button asChild variant="outline" className="h-12"><Link to="/">달력으로</Link></Button>
      </div>
    )
  }

  if (current.kind === 'finish' && session) {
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
        <Button variant="outline" className="h-12" onClick={() => setView({ kind: 'pick' })}>돌아가기</Button>
      </div>
    )
  }

  if (current.kind === 'log' && session && session.items[current.index]) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <h1 className="text-xl font-bold">{live ? '운동 중' : `${dayLabel(session.date)} 기록`}</h1>
        {live && dock.bar}
        <LogView
          key={`${session.id}-${current.index}`}
          onRestStart={dock.start}
          onRestStop={dock.stop}
          session={session}
          itemIndex={current.index}
          editing={!live}
          onNext={() => setView({ kind: 'pick' })}
          onFinish={() => setView({ kind: 'finish' })}
        />
      </div>
    )
  }

  const heading = dateParam ? `${dayLabel(dateParam)} 기록 추가` : !live && session ? `${dayLabel(session.date)} 기록` : '어느 부위를 할까요?'
  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">{heading}</h1>
      {live && dock.bar}
      {session && session.items.length > 0 && (
        <section className="flex flex-col gap-1 rounded-2xl bg-muted p-4">
          <h2 className="text-sm font-semibold">{live ? '오늘 한 종목' : '기록한 종목'}</h2>
          {session.items.map((it, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setView({ kind: 'log', index: i })}
              className="flex min-h-11 items-center justify-between gap-3 text-left text-sm"
            >
              <span>{exercises.get(it.exerciseId)?.name ?? '삭제된 종목'}</span>
              <span className="num text-muted-foreground">{it.sets.filter(s => s.done).length}세트</span>
            </button>
          ))}
        </section>
      )}
      <PartPicker onPick={choosePart} />
      {session && session.items.length > 0 && (
        <Button variant="outline" className="h-12 font-semibold" onClick={() => setView({ kind: 'finish' })}>운동 끝내기</Button>
      )}
      {part && <ExerciseSheet part={part} open onOpenChange={open => !open && setPart(null)} onPick={id => void pickExercise(id)} />}
    </div>
  )
}
