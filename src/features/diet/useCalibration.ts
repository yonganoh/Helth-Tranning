import { useLiveQuery } from 'dexie-react-hooks'
import { dailyIntake } from '@/db/diet'
import { getDietTarget } from '@/db/dietTarget'
import { allBodyEntries, listBodyMetrics } from '@/db/repo'
import { dateKey } from '@/domain/date'
import { BODY_WEIGHT_ID } from '@/domain/body'
import { calibrate, changeOver, type Calibration } from '@/domain/dietCoach'

/** 최근 4주를 본다. 오늘은 아직 다 먹지 않았으니 어제까지 */
export const CALIBRATION_DAYS = 28

export interface CalibrationView {
  result: Calibration | null
  loggedDays: number
  weightCount: number
  /** 몸무게 말고 함께 볼 신체 항목 변화 (허리둘레·체지방률·골격근량 등, 기간 안에 2번 이상 적은 것) */
  others: { name: string; unit: string; delta: number; to: number }[]
}

export function useCalibration(): CalibrationView | undefined {
  return useLiveQuery(async () => {
    const now = Date.now()
    const from = dateKey(now - CALIBRATION_DAYS * 86_400_000)
    const yesterday = dateKey(now - 86_400_000)
    const today = dateKey(now)
    const [intake, entries, metrics, target] = await Promise.all([dailyIntake(from, yesterday), allBodyEntries(), listBodyMetrics(), getDietTarget()])
    const inWindow = entries.filter(e => e.date >= from && e.date <= today)
    const weights = inWindow.filter(e => e.metricId === BODY_WEIGHT_ID)
    const others = metrics
      .filter(m => m.id !== BODY_WEIGHT_ID && !m.hidden)
      .flatMap(m => {
        const c = changeOver(inWindow.filter(e => e.metricId === m.id))
        return c ? [{ name: m.name, unit: m.unit, delta: c.delta, to: c.to }] : []
      })
    return {
      result: calibrate(intake, weights, target.profile?.goal ?? 'keep'),
      loggedDays: intake.filter(d => d.kcal >= 800).length,
      weightCount: weights.length,
      others,
    }
  }, [])
}
