import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { getDietTarget, saveDietTarget } from '@/db/dietTarget'
import { MIN_DAYS, RATE_RANGE } from '@/domain/dietCoach'
import { GOAL_LABELS, type Goal } from '@/domain/dietTarget'
import { fmtKcal } from './format'
import { CALIBRATION_DAYS, type CalibrationView } from './useCalibration'

const PACE = { slow: '보다 느림', ok: ' 안', fast: '보다 빠름' } as const
const signed = (n: number, digits = 1) => `${n > 0 ? '+' : ''}${Number(n.toFixed(digits))}`
const AIM_TEXT: Record<Goal, string> = { lose: '주 0.5% 감량', keep: '유지', gain: '주 0.25% 증량' }

/** 먹은 기록과 체중 추세로 실제 유지 칼로리를 계산해 보여 주고, 목표 칼로리를 바꿀 수 있게 한다 */
export function CalibrationCard({ view, goal, currentKcal }: { view: CalibrationView; goal: Goal; currentKcal: number | null }) {
  const [done, setDone] = useState(false)
  const r = view.result
  const apply = async (kcal: number) => {
    const t = await getDietTarget()
    await saveDietTarget({ ...t, manual: { ...t.manual, kcal } })
    setDone(true)
  }
  const [lo, hi] = RATE_RANGE[goal]
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
      <p className="font-semibold">기록으로 다시 맞추기 (최근 {CALIBRATION_DAYS / 7}주)</p>
      {!r ? (
        <p className="text-muted-foreground">
          기록이 더 필요합니다. 식단 기록 {view.loggedDays}/{MIN_DAYS}일, 몸무게 {view.weightCount}/3번(처음과 마지막이 10일 이상 떨어지게).
          하루 800kcal 미만으로 적은 날은 빼먹은 날로 보고 셈하지 않습니다.
        </p>
      ) : (
        <>
          <p className="num">평균 섭취 {fmtKcal(r.avgIntake)}kcal (기록 {r.loggedDays}일)</p>
          <p className="num">
            몸무게 추세 주당 {signed(r.weeklyKg, 2)}kg ({signed(r.weeklyPct)}%) · {GOAL_LABELS[goal]} 알맞은 범위 {signed(lo, 2)}% ~ {signed(hi, 2)}%{PACE[r.pace]}
          </p>
          <p className="num font-semibold">실제 유지 칼로리 약 {fmtKcal(r.tdee)}kcal</p>
          {view.others.length > 0 && (
            <p className="num text-muted-foreground">
              같이 보기: {view.others.map(o => `${o.name} ${signed(o.delta)}${o.unit} (${o.to}${o.unit})`).join(' · ')}
            </p>
          )}
          <p className="num">{AIM_TEXT[goal]}에 맞춘 목표: <b>{fmtKcal(r.suggestKcal)}kcal</b>{currentKcal ? ` (지금 ${fmtKcal(currentKcal)}kcal)` : ''}</p>
          {done ? (
            <p role="status" className="text-ok">목표 칼로리를 {fmtKcal(r.suggestKcal)}kcal로 바꿨습니다. 탄수화물·지방은 새 칼로리에 맞춰 다시 나눕니다.</p>
          ) : (
            currentKcal !== r.suggestKcal && (
              <Button className="h-11" onClick={() => void apply(r.suggestKcal)}>목표 칼로리를 {fmtKcal(r.suggestKcal)}kcal로</Button>
            )
          )}
          <p className="text-xs text-muted-foreground">
            지방 1kg을 7,700kcal로 보고 거꾸로 계산한 추정입니다. 몸무게는 같은 조건(아침 공복 등)으로 자주 잴수록 정확합니다.
          </p>
        </>
      )}
    </div>
  )
}
