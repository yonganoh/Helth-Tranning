import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { saveMyFood } from '@/db/diet'
import type { MyFood } from '@/domain/types'

const FIELDS = [
  ['kcal', '칼로리 (kcal)'],
  ['carb', '탄수화물 (g)'],
  ['prot', '단백질 (g)'],
  ['fat', '지방 (g)'],
] as const

/** 포장지의 영양 표시처럼 "기준량당 값"을 적으면 100g(ml)당 값으로 바꿔 저장한다 */
export function MyFoodDialog({ initialName, onSaved, onClose }: { initialName: string; onSaved: (f: MyFood) => void; onClose: () => void }) {
  const [name, setName] = useState(initialName)
  const [unit, setUnit] = useState<'g' | 'ml'>('g')
  const [values, setValues] = useState<Record<string, string>>({ base: '', kcal: '', carb: '', prot: '', fat: '' })
  const [error, setError] = useState('')
  const num = (k: string) => Number((values[k] ?? '').replace(',', '.'))

  const save = async () => {
    if (!name.trim()) return setError('이름을 입력하세요.')
    const base = num('base')
    if (!(base > 0)) return setError('기준량은 0보다 큰 숫자로 적어 주세요. 예: 1개가 55g이면 55')
    for (const [k, label] of FIELDS) {
      if (!Number.isFinite(num(k)) || num(k) < 0 || values[k].trim() === '') return setError(`${label}을 0 이상의 숫자로 적어 주세요.`)
    }
    const per100 = (k: string) => Math.round((num(k) / base) * 100 * 100) / 100
    // 기준량을 g이 아니라 "1"(개)로 적으면 100g당 값이 말이 안 되게 커진다
    if (per100('kcal') > 2000 || ['carb', 'prot', 'fat'].some(k => per100(k) > 1000)) {
      return setError(`기준량은 개수가 아니라 ${unit}으로 적어 주세요. 예: 1개가 55${unit}이면 55`)
    }
    const food = await saveMyFood({
      name, unit, serving: base, ingredients: null,
      kcal: per100('kcal'), carb: per100('carb'), prot: per100('prot'), fat: per100('fat'), sugar: null, sodium: null,
    })
    onSaved(food)
  }

  const field = (key: string, label: string) => (
    <label key={key} className="flex flex-col gap-1 text-sm">
      {label}
      <Input inputMode="decimal" value={values[key]} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} className="num h-11" />
    </label>
  )

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>내 음식 만들기</DialogTitle>
          <DialogDescription>포장지의 영양 표시를 그대로 옮기면 됩니다. 예: 1개(55g)당 200kcal</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm">
          이름
          <Input value={name} onChange={e => setName(e.target.value)} className="h-11" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {field('base', `기준량 (${unit})`)}
          <label className="flex flex-col gap-1 text-sm">
            단위
            <select value={unit} onChange={e => setUnit(e.target.value as 'g' | 'ml')} className="h-11 rounded-md border bg-transparent px-2 text-sm">
              <option value="g">g (먹는 것)</option>
              <option value="ml">ml (마시는 것)</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">{FIELDS.map(([k, label]) => field(k, label))}</div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onClose}>취소</Button>
          <Button className="h-11" onClick={() => void save()}>저장</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
