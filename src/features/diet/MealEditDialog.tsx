import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { deleteMeal, saveMealSet, saveMyFood, updateMeal } from '@/db/diet'
import { mealTotals } from '@/domain/food'
import type { Meal } from '@/domain/types'
import { clock, parseClock } from './format'

type Step = 'edit' | 'confirmDelete' | 'saveAsFood' | 'saveAsSet'

/** 끼니의 이름·시각을 고치고, 지우고, 내 음식으로 저장한다 */
export function MealEditDialog({ meal, onClose }: { meal: Meal; onClose: () => void }) {
  const [step, setStep] = useState<Step>('edit')
  const [name, setName] = useState(meal.name)
  const [time, setTime] = useState(clock(meal.at))
  const [foodName, setFoodName] = useState(meal.name)
  const [portions, setPortions] = useState('1')
  const [setTitle, setSetTitle] = useState(meal.name)
  const [error, setError] = useState('')

  const save = async () => {
    const at = parseClock(time)
    if (at === null) return setError('시각은 0:00~23:59 사이로, 9:30이나 0930처럼 적어 주세요.')
    await updateMeal(meal.id, { name: name.trim(), at })
    onClose()
  }

  // 재료(끼니에 넣은 음식)의 합계를 전체 양으로 나눠 100g당 값으로 바꾸고, 몇 인분인지로 1인분 양을 정한다
  const saveAsFood = async () => {
    const n = Number(portions.replace(',', '.'))
    if (!foodName.trim()) return setError('이름을 입력하세요.')
    if (!(n > 0)) return setError('몇 인분인지 0보다 큰 숫자로 적어 주세요.')
    const total = meal.items.reduce((a, it) => a + it.amount, 0)
    const t = mealTotals(meal.items)
    const per100 = (v: number) => Math.round((v / total) * 100 * 100) / 100
    // 당류·나트륨을 모르는 재료가 하나라도 있으면 0으로 치지 않고 비워 둔다
    const known = (k: 'sugar' | 'sodium') => meal.items.every(it => it.per100[k] !== null)
    await saveMyFood({
      // g와 ml가 섞이면 1ml를 1g으로 보고 g으로 둔다 (물·음료 기준. 기름처럼 가벼운 것은 조금 다르다)
      name: foodName, unit: meal.items.every(it => it.unit === 'ml') ? 'ml' : 'g', serving: Math.round((total / n) * 10) / 10,
      ingredients: meal.items.map(({ planned: _p, ...it }) => it),
      kcal: per100(t.kcal), carb: per100(t.carb), prot: per100(t.prot), fat: per100(t.fat),
      sugar: known('sugar') ? per100(t.sugar) : null, sodium: known('sodium') ? per100(t.sodium) : null,
    })
    onClose()
  }

  const saveAsSet = async () => {
    if (!setTitle.trim()) return setError('세트 이름을 입력하세요.')
    await saveMealSet(setTitle, meal.items)
    onClose()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        {step === 'edit' && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>끼니 고치기</DialogTitle>
              <DialogDescription>이름은 비워 둬도 됩니다. 비우면 순서대로 1끼, 2끼처럼 보입니다.</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1 text-sm">
              끼니 이름
              <Input value={name} placeholder="예: 늦은 아침, 운동 전" onChange={e => setName(e.target.value)} className="h-11" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              먹은 시각
              <Input inputMode="numeric" value={time} onChange={e => setTime(e.target.value)} className="num h-11" />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button className="h-11" onClick={() => void save()}>저장</Button>
            {meal.items.length > 0 && (
              <Button variant="outline" className="h-11" onClick={() => { setError(''); setStep('saveAsSet') }}>끼니 세트로 저장</Button>
            )}
            {meal.items.length > 0 && (
              <Button variant="outline" className="h-11" onClick={() => { setError(''); setStep('saveAsFood') }}>내 음식으로 저장</Button>
            )}
            <Button variant="outline" className="h-11 text-destructive" onClick={() => setStep('confirmDelete')}>끼니 지우기</Button>
          </>
        )}
        {step === 'confirmDelete' && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>이 끼니를 지울까요?</DialogTitle>
              <DialogDescription>넣은 음식 {meal.items.length}개도 함께 지워지고 되돌릴 수 없습니다.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setStep('edit')}>취소</Button>
              <Button variant="destructive" className="h-11" onClick={() => void deleteMeal(meal.id).then(onClose)}>지우기</Button>
            </DialogFooter>
          </>
        )}
        {step === 'saveAsSet' && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>끼니 세트로 저장</DialogTitle>
              <DialogDescription>이 끼니의 음식 {meal.items.length}개를 양 그대로 묶어 둡니다. 「음식 추가」에서 한 번에 넣을 수 있습니다.</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1 text-sm">
              세트 이름
              <Input value={setTitle} placeholder="예: 출근 아침, 운동 후" onChange={e => setSetTitle(e.target.value)} className="h-11" />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setStep('edit')}>취소</Button>
              <Button className="h-11" onClick={() => void saveAsSet()}>저장</Button>
            </DialogFooter>
          </>
        )}
        {step === 'saveAsFood' && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle>내 음식으로 저장</DialogTitle>
              <DialogDescription>이 끼니의 음식을 재료로 묶어 하나의 음식으로 만듭니다. 다음부터 검색 맨 위에 나옵니다.</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1 text-sm">
              이름
              <Input value={foodName} onChange={e => setFoodName(e.target.value)} className="h-11" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              몇 인분
              <Input inputMode="decimal" value={portions} onChange={e => setPortions(e.target.value)} className="num h-11" />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setStep('edit')}>취소</Button>
              <Button className="h-11" onClick={() => void saveAsFood()}>저장</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
