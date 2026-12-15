import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getDietTarget, saveDietTarget, type DietTargetSetting } from '@/db/dietTarget'
import { allBodyEntries } from '@/db/repo'
import { ACTIVITY_LABELS, effectiveTarget, GOAL_LABELS, suggestTarget, type DietProfile, type Goal, type Sex, type Target } from '@/domain/dietTarget'
import { CalibrationCard } from '@/features/diet/CalibrationCard'
import { useCalibration } from '@/features/diet/useCalibration'

const MANUAL: [keyof Target, string, string][] = [
  ['kcal', '칼로리', 'kcal'],
  ['carb', '탄수화물', 'g'],
  ['prot', '단백질', 'g'],
  ['fat', '지방', 'g'],
]
const select = 'h-11 rounded-md border bg-transparent px-2 text-sm'
const fmt = (n: number) => n.toLocaleString('ko-KR')
const toText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))

function Form({ saved, latestWeight, onMessage: setMessage }: { saved: DietTargetSetting; latestWeight: number | null; onMessage: (text: string) => void }) {
  const p = saved.profile
  const [sex, setSex] = useState<string>(p?.sex ?? '')
  const [age, setAge] = useState(toText(p?.age))
  const [height, setHeight] = useState(toText(p?.height))
  const [weight, setWeight] = useState(toText(p?.weight))
  const [activity, setActivity] = useState<string>(toText(p?.activity))
  const [goal, setGoal] = useState<string>(p?.goal ?? '')
  const [manual, setManual] = useState<Record<string, string>>(() => Object.fromEntries(MANUAL.map(([k]) => [k, toText(saved.manual[k])])))
  const [error, setError] = useState('')

  const num = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.')))
  const profile: DietProfile | null =
    sex && activity !== '' && goal && num(age) && num(height)
      ? { sex: sex as Sex, age: num(age)!, height: num(height)!, weight: num(weight), activity: Number(activity) as DietProfile['activity'], goal: goal as Goal }
      : null
  const suggestion = profile ? suggestTarget({ ...profile, weight: profile.weight ?? latestWeight }) : null

  const save = async () => {
    setMessage('')
    setError('')
    const filled = [sex, age, height, activity, goal].filter(v => v.trim() !== '').length
    if (filled > 0 && filled < 5) return setError('목표를 계산하려면 성별·나이·키·활동량·목표를 모두 채우거나, 모두 비워 두세요.')
    const [a, h, w] = [num(age), num(height), num(weight)]
    if (a !== null && !(a >= 10 && a <= 110)) return setError('나이는 10~110 사이의 숫자로 적어 주세요.')
    if (h !== null && !(h >= 100 && h <= 250)) return setError('키는 cm로 적어 주세요 (예: 175).')
    if (w !== null && !(w >= 20 && w <= 400)) return setError('몸무게는 kg로 적어 주세요 (예: 72.5).')
    const values: Record<string, number | null> = {}
    for (const [k, label] of MANUAL) {
      const n = num(manual[k])
      if (n !== null && !(n > 0)) return setError(`직접 정한 ${label}는 0보다 큰 숫자로 적거나 비워 두세요.`)
      values[k] = n === null ? null : Math.round(n)
    }
    await saveDietTarget({ profile, manual: values as DietTargetSetting['manual'] })
    setMessage('저장했습니다.')
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">몸 정보를 넣으면 하루 목표를 계산해 제안합니다. 아래 칸에 직접 적은 값이 있으면 그 값을 씁니다.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          성별
          <select value={sex} onChange={e => setSex(e.target.value)} className={select}>
            <option value="">고르기</option>
            <option value="male">남성</option>
            <option value="female">여성</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          나이
          <Input inputMode="numeric" value={age} onChange={e => setAge(e.target.value)} className="num h-11" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          키 (cm)
          <Input inputMode="decimal" value={height} onChange={e => setHeight(e.target.value)} className="num h-11" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          몸무게 (kg)
          <Input
            inputMode="decimal"
            value={weight}
            placeholder={latestWeight ? `신체 탭의 최근 몸무게 ${latestWeight}kg` : '비우면 신체 탭 값'}
            onChange={e => setWeight(e.target.value)}
            className="num h-11"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        활동량
        <select value={activity} onChange={e => setActivity(e.target.value)} className={select}>
          <option value="">고르기</option>
          {ACTIVITY_LABELS.map((label, i) => <option key={label} value={String(i)}>{label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        목표
        <select value={goal} onChange={e => setGoal(e.target.value)} className={select}>
          <option value="">고르기</option>
          {(Object.keys(GOAL_LABELS) as Goal[]).map(g => <option key={g} value={g}>{GOAL_LABELS[g]}</option>)}
        </select>
      </label>
      <p className="num rounded-lg bg-muted p-3 text-sm">
        {suggestion
          ? `계산한 목표: ${fmt(suggestion.kcal)}kcal · 탄수화물 ${suggestion.carb}g · 단백질 ${suggestion.prot}g · 지방 ${suggestion.fat}g`
          : '성별·나이·키·활동량·목표와 몸무게가 있으면 목표를 계산합니다.'}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {MANUAL.map(([k, label, unit]) => (
          <label key={k} className="flex flex-col gap-1 text-sm">
            {`직접 정한 ${label} (${unit})`}
            <Input
              inputMode="numeric"
              value={manual[k]}
              placeholder={suggestion ? `계산값 ${fmt(suggestion[k])}` : '비워 두기'}
              onChange={e => setManual(m => ({ ...m, [k]: e.target.value }))}
              className="num h-11"
            />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">일반적인 계산식(Mifflin-St Jeor)으로 낸 추정이며 의학적 처방이 아닙니다.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-11" onClick={() => void save()}>목표 저장</Button>
    </div>
  )
}

export function DietTargetManager() {
  const saved = useLiveQuery(getDietTarget, [])
  const latestWeight = useLiveQuery(async () => [...(await allBodyEntries())].reverse().find(e => e.metricId === 'weight')?.value ?? null, [])
  const calibration = useCalibration()
  // 저장하면 입력 칸을 새로 만들기 때문에(key) 안내 글은 바깥에 둔다
  const [message, setMessage] = useState('')
  if (!saved || latestWeight === undefined) return null
  const current = effectiveTarget(saved.profile ? { ...saved.profile, weight: saved.profile.weight ?? latestWeight } : null, saved.manual)
  return (
    <div className="flex flex-col gap-3">
      {/* 목표가 밖에서 바뀌면(아래 카드의 버튼) 입력 칸을 새 값으로 다시 채운다 */}
      <Form key={JSON.stringify(saved)} saved={saved} latestWeight={latestWeight} onMessage={setMessage} />
      {message && <p role="status" className="text-sm text-ok">{message}</p>}
      {calibration && <CalibrationCard view={calibration} goal={saved.profile?.goal ?? 'keep'} currentKcal={current?.kcal ?? null} />}
    </div>
  )
}
