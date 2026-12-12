import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ChevronRight, Circle, MoreVertical, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { addMeal, addMealItem, addMealItems, copyDayTo, copyMealTo, getDietPrefs, markEaten, mealsOn, removeMealItem, updateMealItem, type MealSet } from '@/db/diet'
import { getDietTarget } from '@/db/dietTarget'
import { backupIfStale } from '@/db/driveSync'
import { allBodyEntries } from '@/db/repo'
import { dateKey, parseDateKey } from '@/domain/date'
import { effectiveTarget } from '@/domain/dietTarget'
import { defaultAmount, displayName, eatenItems, mealTotals, nutritionFor, type Food, type Totals } from '@/domain/food'
import type { Meal, MealItem } from '@/domain/types'
import { AmountDialog } from './AmountDialog'
import { CopyDayDialog } from './CopyDayDialog'
import { FoodSheet } from './FoodSheet'
import { clock, fmt, fmtKcal, nowMinutes } from './format'
import { CalibrationCard } from './CalibrationCard'
import { MealEditDialog } from './MealEditDialog'
import { useCalibration } from './useCalibration'

const WEEKDAYS = '일월화수목금토'
const heading = (key: string) => {
  const d = parseDateKey(key)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`
}
const shift = (key: string, days: number) => {
  const d = parseDateKey(key)
  d.setDate(d.getDate() + days)
  return dateKey(d.getTime())
}
const itemAsFood = (it: MealItem): Food => ({ ...it.per100, id: it.foodId, name: it.name, maker: '', unit: it.unit, serving: null, pack: null, kind: 'raw' })

type Target = ReturnType<typeof effectiveTarget>

function Bar({ label, value, goal, unit }: { label: string; value: number; goal: number | null; unit: string }) {
  if (!goal) return <p className="num text-sm">{label} {fmt(value)}{unit}</p>
  const over = value - goal
  return (
    <div className="flex flex-col gap-1">
      <p className="num text-sm">
        {label} {fmt(value)} / {fmt(goal)}{unit}
        {over > 0 ? ` (${fmt(over)}${unit} 넘음)` : ''}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2 shadow-well" aria-hidden>
        <div className={over > 0 ? 'h-full bg-destructive' : 'h-full bg-primary'} style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} />
      </div>
    </div>
  )
}

function DayTotals({ totals, target, withPlan }: { totals: Totals; target: Target; withPlan: number | null }) {
  return (
    <section aria-label="하루 합계" className="flex flex-col gap-2 rounded-2xl border p-4">
      {target?.kcal ? (
        <>
          <p className="num text-2xl font-bold">{fmtKcal(totals.kcal)} / {fmtKcal(target.kcal)}kcal</p>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2 shadow-well" aria-hidden>
            <div className={totals.kcal > target.kcal ? 'h-full bg-destructive' : 'h-full bg-primary'} style={{ width: `${Math.min(100, (totals.kcal / target.kcal) * 100)}%` }} />
          </div>
        </>
      ) : (
        <p className="num text-2xl font-bold">{fmtKcal(totals.kcal)}kcal</p>
      )}
      {withPlan !== null && <p className="num text-sm text-muted-foreground">계획 포함 {fmtKcal(withPlan)}kcal</p>}
      <Bar label="탄수화물" value={totals.carb} goal={target?.carb ?? null} unit="g" />
      <Bar label="단백질" value={totals.prot} goal={target?.prot ?? null} unit="g" />
      <Bar label="지방" value={totals.fat} goal={target?.fat ?? null} unit="g" />
      {!target && <p className="text-xs text-muted-foreground">설정의 「식단 목표」에서 하루 목표를 정하면 목표와 함께 보여 줍니다.</p>}
    </section>
  )
}

type Editing =
  | { kind: 'add'; mealId: string; food: Food; initial: number }
  | { kind: 'edit'; mealId: string; index: number; food: Food; initial: number }

export function DietPage() {
  const [params, setParams] = useSearchParams()
  const today = dateKey(Date.now())
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today
  const meals = useLiveQuery(() => mealsOn(date), [date])
  const target = useLiveQuery(async () => {
    const t = await getDietTarget()
    // 몸무게를 비워 두면 신체 탭의 최근 몸무게로 계산한다
    const weight = t.profile?.weight ?? [...(await allBodyEntries())].reverse().find(e => e.metricId === 'weight')?.value ?? null
    return effectiveTarget(t.profile ? { ...t.profile, weight } : null, t.manual)
  }, [])
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [mealEdit, setMealEdit] = useState<Meal | null>(null)
  const [menu, setMenu] = useState(false)
  const [calibrating, setCalibrating] = useState(false)
  const calibration = useCalibration()
  const goal = useLiveQuery(async () => (await getDietTarget()).profile?.goal ?? 'keep', [])
  // 복사할 끼니 id, 하루 전체면 'day'
  const [copying, setCopying] = useState<string | null>(null)
  const isFuture = date > today
  // 빠르게 두 번 눌러 끼니가 둘 생기지 않게 한다
  const [busy, setBusy] = useState(false)
  const once = (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    void work().finally(() => setBusy(false))
  }

  const go = (key: string) => setParams(key === today ? {} : { date: key }, { replace: true })

  const pick = async (food: Food, amount?: number) => {
    if (!sheetFor) return
    const prefs = await getDietPrefs()
    setEditing({ kind: 'add', mealId: sheetFor, food, initial: amount ?? defaultAmount(food, prefs.lastAmount[food.id]) })
    setSheetFor(null)
  }

  const pickSet = async (set: MealSet) => {
    if (!sheetFor) return
    const mealId = sheetFor
    setSheetFor(null)
    await addMealItems(mealId, set.items, isFuture)
    void backupIfStale()
  }

  const saveAmount = async (amount: number) => {
    if (!editing) return
    if (editing.kind === 'add') {
      const f = editing.food
      await addMealItem(editing.mealId, {
        foodId: f.id, name: f.name, unit: f.unit, amount,
        per100: { kcal: f.kcal, carb: f.carb, prot: f.prot, fat: f.fat, sugar: f.sugar, sodium: f.sodium },
        // 미래 날짜에 넣는 음식은 계획이다
        ...(isFuture ? { planned: true as const } : {}),
      })
      // 드라이브에 연결돼 있으면 가끔(12시간에 한 번) 같이 올린다
      void backupIfStale()
    } else {
      await updateMealItem(editing.mealId, editing.index, amount)
    }
    setEditing(null)
  }

  const all = (meals ?? []).flatMap(m => m.items)
  const total = mealTotals(eatenItems(all))
  const hasPlan = all.some(it => it.planned)
  // 계획까지 넣은 양 기준으로 남은 목표 (계획한 날에 음식을 더할 때도 맞게)
  const withPlanTotal = mealTotals(all)
  const remaining = target
    ? { kcal: target.kcal === null ? null : Math.round(target.kcal - withPlanTotal.kcal), prot: target.prot === null ? null : Math.round(target.prot - withPlanTotal.prot) }
    : null

  const copyTo = async (to: string) => {
    const from = copying
    setCopying(null)
    if (from === 'day') await copyDayTo(date, to, today)
    else if (from) await copyMealTo(from, to, (meals ?? []).find(m => m.id === from)?.at ?? nowMinutes(), today)
    go(to)
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="이전 날" className="grid size-11 place-items-center rounded-full" onClick={() => go(shift(date, -1))}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <h1 className="min-w-0 truncate text-lg font-bold whitespace-nowrap">{heading(date)}{isFuture ? ' 계획' : ''}</h1>
        <span className="flex">
          <button type="button" aria-label="다음 날" className="grid size-11 place-items-center rounded-full" onClick={() => go(shift(date, 1))}>
            <ChevronRight className="size-5" aria-hidden />
          </button>
          <button type="button" aria-label="식단 메뉴" className="-mr-2 grid size-11 place-items-center rounded-full" onClick={() => setMenu(true)}>
            <MoreVertical className="size-5" aria-hidden />
          </button>
        </span>
      </div>

      <DayTotals totals={total} target={target ?? null} withPlan={hasPlan ? mealTotals(all).kcal : null} />
      {calibration?.result && target?.kcal && Math.abs(calibration.result.suggestKcal - target.kcal) >= 100 && (
        <button type="button" onClick={() => setCalibrating(true)} className="-mt-2 min-h-11 rounded-xl border border-primary/40 px-3 py-2 text-left text-sm">
          <span className="num">최근 기록으로 보면 목표 칼로리는 <b>{fmtKcal(calibration.result.suggestKcal)}kcal</b>가 맞습니다 (지금 {fmtKcal(target.kcal)}).</span>{' '}
          <span className="text-primary">자세히</span>
        </button>
      )}

      {meals && meals.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {isFuture ? '아직 계획한 끼니가 없습니다. 「끼니 추가」로 미리 정해 두세요.' : '아직 기록한 끼니가 없습니다. 「끼니 추가」를 눌러 시작하세요.'}
        </p>
      )}

      {meals?.map((m, i) => {
        const title = `${m.name || `${i + 1}끼`} · ${clock(m.at)}`
        const t = mealTotals(eatenItems(m.items))
        const planned = m.items.some(it => it.planned)
        return (
          <section key={m.id} aria-label={title} className="flex flex-col gap-2 rounded-2xl bg-muted p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{title}</h2>
              <span className="flex items-center gap-1">
                {planned && !isFuture && (
                  <button type="button" className="h-11 rounded-lg px-2 text-sm font-medium text-primary" onClick={() => void markEaten(m.id, 'all')}>
                    모두 먹음
                  </button>
                )}
                <span className="num text-sm text-muted-foreground">{fmtKcal(t.kcal)}kcal</span>
                <button type="button" aria-label="끼니 고치기" className="grid size-11 place-items-center rounded-lg" onClick={() => setMealEdit(m)}>
                  <Pencil className="size-4" aria-hidden />
                </button>
              </span>
            </div>
            {m.items.map((it, k) => (
              <div key={k} className="flex items-center gap-1">
                {planned && (
                  // 미래 날짜에서는 아직 먹을 수 없으므로 체크 대신 빈 동그라미만 보인다
                  it.planned && isFuture ? (
                    <span className="-ml-2 grid size-11 shrink-0 place-items-center text-muted-foreground opacity-60" aria-hidden>
                      <Circle className="size-5" />
                    </span>
                  ) : it.planned ? (
                    <button type="button" aria-label={`${displayName(it)} 먹음`} className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" onClick={() => void markEaten(m.id, k)}>
                      <Circle className="size-5" aria-hidden />
                    </button>
                  ) : (
                    <span className="-ml-2 grid size-11 shrink-0 place-items-center text-primary" aria-hidden>
                      <Check className="size-5" />
                    </span>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setEditing({ kind: 'edit', mealId: m.id, index: k, food: itemAsFood(it), initial: it.amount })}
                  className={`flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 text-left text-sm ${it.planned ? 'opacity-60' : ''}`}
                >
                  <span className="min-w-0">{displayName(it)}</span>{' '}
                  <span className="num shrink-0 text-muted-foreground">
                    {fmt(it.amount)}{it.unit} · {fmtKcal(nutritionFor(it.per100, it.amount).kcal)}kcal
                  </span>
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11 min-w-28 flex-1 bg-background" onClick={() => setSheetFor(m.id)}>음식 추가</Button>
              {date < today && m.items.length > 0 && (
                <Button variant="outline" className="h-11 min-w-28 flex-1 bg-background" disabled={busy} onClick={() => once(() => copyMealTo(m.id, today, nowMinutes(), today))}>
                  오늘 다시 먹기
                </Button>
              )}
              {m.items.length > 0 && (
                <Button variant="outline" className="h-11 min-w-28 flex-1 bg-background" onClick={() => setCopying(m.id)}>
                  다른 날로 복사
                </Button>
              )}
            </div>
          </section>
        )
      })}

      <Button className="h-14 text-base font-bold" disabled={busy} onClick={() => once(() => addMeal(date, nowMinutes()))}>끼니 추가</Button>

      <FoodSheet
        open={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        onPick={(f, a) => void pick(f, a)}
        onPickSet={set => void pickSet(set)}
        remaining={remaining}
      />
      {editing && (
        <AmountDialog
          key={`${editing.mealId}-${editing.kind === 'edit' ? editing.index : 'new'}`}
          food={editing.food}
          initial={editing.initial}
          mode={editing.kind}
          onSave={a => void saveAmount(a)}
          onRemove={editing.kind === 'edit' ? () => void removeMealItem(editing.mealId, editing.index).then(() => setEditing(null)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
      {menu && (
        <Dialog open onOpenChange={open => !open && setMenu(false)}>
          <DialogContent>
            <DialogHeader className="text-left">
              <DialogTitle>식단 메뉴</DialogTitle>
              <DialogDescription className="sr-only">이 날 식단으로 할 일을 고릅니다.</DialogDescription>
            </DialogHeader>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => {
                setMenu(false)
                setCalibrating(true)
              }}
            >
              기록으로 목표 칼로리 다시 맞추기
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled={!all.length}
              onClick={() => {
                setMenu(false)
                setCopying('day')
              }}
            >
              이 날 식단 복사
            </Button>
          </DialogContent>
        </Dialog>
      )}
      {copying && (
        <CopyDayDialog
          title={copying === 'day' ? '이 날 식단 복사' : '다른 날로 복사'}
          initial={shift(today, 1)}
          onCopy={to => void copyTo(to)}
          onClose={() => setCopying(null)}
        />
      )}
      {calibrating && calibration && (
        <Dialog open onOpenChange={open => !open && setCalibrating(false)}>
          <DialogContent>
            <DialogHeader className="text-left">
              <DialogTitle>목표 칼로리 다시 맞추기</DialogTitle>
              <DialogDescription>먹은 기록과 몸무게 변화로 계산했습니다.</DialogDescription>
            </DialogHeader>
            <CalibrationCard view={calibration} goal={goal ?? 'keep'} currentKcal={target?.kcal ?? null} />
          </DialogContent>
        </Dialog>
      )}
      {mealEdit && <MealEditDialog key={mealEdit.id} meal={mealEdit} onClose={() => setMealEdit(null)} />}
    </div>
  )
}
