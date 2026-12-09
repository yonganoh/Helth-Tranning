import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { requestDriveBackup } from '@/db/driveSync'
import { createSessionOn, deleteSession, loadPlanItems } from '@/db/repo'
import { useBodyWeightAt } from '@/db/hooks'
import { parseDateKey } from '@/domain/date'
import { eatenItems, mealTotals, plannedItems } from '@/domain/food'
import { summarizeDay } from '@/domain/session'
import type { Exercise, Meal, Session, SessionItem, Settings } from '@/domain/types'
import { CopyToPlanDialog } from './CopyToPlanDialog'

const plannedCount = (meals: Meal[]) => plannedItems(meals.flatMap(m => m.items)).length
const kcalText = (n: number) => Math.round(n).toLocaleString('ko-KR')

const WEEKDAYS = '일월화수목금토'

interface Props {
  date: string
  todayKey: string
  sessions: Session[]
  meals: Meal[]
  /** 미래 날은 계획 전체, 오늘·지난 날은 아직 운동에 넣지 않은 계획 종목 */
  planItems: SessionItem[]
  /** 이 날 기록 추가 창을 연다 */
  onAdd: () => void
  exercises: Map<string, Exercise>
  settings: Settings
}

export function DaySummaryCard({ date, todayKey, sessions, meals, planItems, onAdd, exercises, settings }: Props) {
  const navigate = useNavigate()
  const bodyWeightAt = useBodyWeightAt()
  const [deleting, setDeleting] = useState<Session | null>(null)
  const [copying, setCopying] = useState<Session | null>(null)
  const [moving, setMoving] = useState(false)
  const d = parseDateKey(date)
  const day = summarizeDay(sessions, exercises, bodyWeightAt)
  const isFuture = date > todayKey

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
      <h2 className="text-sm font-semibold">
        {d.getMonth() + 1}월 {d.getDate()}일 ({WEEKDAYS[d.getDay()]})
      </h2>

      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{isFuture ? '아직 오지 않은 날입니다.' : '기록이 없는 날입니다.'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {day.parts.map(p => (
              <span key={p} className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" style={{ background: settings.partColors[p] }}>
                {settings.partNames[p]}
              </span>
            ))}
            {day.minutes > 0 && <span className="num ml-auto text-xs text-muted-foreground">{day.minutes}분</span>}
          </div>
          {day.stretchPre + day.stretchPost > 0 && (
            <p className="text-sm text-muted-foreground">
              스트레칭 전 {day.stretchPre}개 · 후 {day.stretchPost}개
            </p>
          )}
          {sessions.map(s => {
            const one = summarizeDay([s], exercises, bodyWeightAt)
            return (
              <div key={s.id} className="flex flex-col gap-1 border-t pt-2 first:border-t-0 first:pt-0">
                {one.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-3 text-sm">
                    <span>{l.name}</span>
                    <span className="num shrink-0 text-muted-foreground">{l.text}</span>
                  </div>
                ))}
                {s.memo && <p className="text-xs text-muted-foreground">{s.memo}</p>}
                <div className="mt-1 flex gap-2">
                  <Button asChild variant="outline" className="h-11 flex-1">
                    <Link to={`/workout?edit=${s.id}`}>수정</Link>
                  </Button>
                  <Button variant="outline" className="h-11 flex-1" onClick={() => setDeleting(s)}>
                    삭제
                  </Button>
                  <Button variant="outline" className="h-11 flex-[1.4] px-2" onClick={() => setCopying(s)}>
                    계획으로 복사
                  </Button>
                </div>
              </div>
            )
          })}
        </>
      )}

      {planItems.length > 0 && (
        <div className="flex flex-col gap-2">
          <Link to={`/workout?plan=${date}`} className="flex min-h-11 items-center rounded-lg border border-dashed bg-background px-3 text-sm">
            운동 계획: {exercises.get(planItems[0].exerciseId)?.name ?? '종목'}
            {planItems.length > 1 && ` 외 ${planItems.length - 1}개`}
          </Link>
          {date < todayKey && (
            <Button
              variant="outline"
              className="h-11"
              disabled={moving}
              onClick={async () => {
                // 지난 날 계획을 그날 한 운동으로 옮긴다. 세트는 미완료로 깔리므로 수정 화면에서 체크한다
                setMoving(true)
                const s = await createSessionOn(date)
                await loadPlanItems(s.id, planItems)
                navigate(`/workout?edit=${s.id}`)
              }}
            >
              이 날 기록으로 옮기기
            </Button>
          )}
        </div>
      )}

      {meals.length > 0 && (
        <Link to={`/diet?date=${date}`} className={`num flex min-h-11 items-center rounded-lg border bg-background px-3 text-sm ${isFuture ? 'border-dashed' : ''}`}>
          {isFuture
            ? `식단 계획: 끼니 ${meals.length} · ${kcalText(mealTotals(meals.flatMap(m => m.items)).kcal)}kcal`
            : `식단 ${kcalText(mealTotals(eatenItems(meals.flatMap(m => m.items))).kcal)}kcal · 끼니 ${meals.length}${plannedCount(meals) > 0 ? ` · 계획 ${plannedCount(meals)}개` : ''}`}
        </Link>
      )}

      {!isFuture && (
        <Button variant="outline" className="h-11" onClick={onAdd}>
          이 날 기록 추가
        </Button>
      )}

      {copying && <CopyToPlanDialog session={copying} todayKey={todayKey} onClose={() => setCopying(null)} />}

      <Dialog open={deleting !== null} onOpenChange={open => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>이 운동 기록을 지울까요?</DialogTitle>
            <DialogDescription>지운 기록은 되돌릴 수 없습니다.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setDeleting(null)}>취소</Button>
            <Button
              variant="destructive"
              className="h-11"
              onClick={async () => {
                if (deleting) await deleteSession(deleting.id)
                // 지운 것도 드라이브 백업에 반영한다
                void requestDriveBackup()
                setDeleting(null)
              }}
            >
              삭제
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
