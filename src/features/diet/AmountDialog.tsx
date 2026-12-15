import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { displayName, nutritionFor, portionsOf, type Food } from '@/domain/food'
import { fmt, fmtKcal } from './format'

interface Props {
  food: Food
  /** 처음 보여 줄 양 (g 또는 ml) */
  initial: number
  mode: 'add' | 'edit'
  onSave: (amount: number) => void
  onRemove?: () => void
  onClose: () => void
}

/** 먹은 양을 정한다. g(ml)로 적거나, 1회 제공량·1인분 같은 단위의 개수로 적는다 */
export function AmountDialog({ food, initial, mode, onSave, onRemove, onClose }: Props) {
  const portions = portionsOf(food)
  // 처음 양이 어떤 단위의 1개와 같으면 그 단위로 보여 준다 (예: 1인분 600g → 1인분 × 1)
  const start = portions.find(p => p.grams !== 1 && p.grams === initial) ?? portions[0]
  const [grams, setGrams] = useState(start.grams)
  const [text, setText] = useState(String(start.grams === 1 ? initial : 1))
  const [error, setError] = useState('')

  const value = Number(text.replace(',', '.'))
  const amount = Number.isFinite(value) && value > 0 ? Math.round(value * grams * 100) / 100 : null
  const n = amount === null ? null : nutritionFor(food, amount)

  const save = () => {
    if (amount === null) return setError('양은 0보다 큰 숫자로 적어 주세요.')
    if (amount > 100_000) return setError('양이 너무 큽니다. 단위를 확인해 주세요.')
    onSave(amount)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader className="text-left">
          <DialogTitle>{displayName(food)}</DialogTitle>
          <DialogDescription>
            {food.maker ? `${food.maker} · ` : ''}100{food.unit}당 {fmtKcal(food.kcal)}kcal
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[1fr_1.4fr] gap-2">
          <label className="flex flex-col gap-1 text-sm">
            양
            <Input inputMode="decimal" value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} className="num h-12 text-lg font-bold" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            단위
            <select value={String(grams)} onChange={e => {
              const next = Number(e.target.value)
              // 단위를 바꾸면 지금 양이 그대로 이어지도록 숫자를 바꿔 준다
              if (amount !== null) setText(String(Math.round((amount / next) * 100) / 100))
              setGrams(next)
            }} className="h-12 rounded-md border bg-transparent px-2 text-sm">
              {portions.map(p => <option key={p.label} value={String(p.grams)}>{p.label}</option>)}
            </select>
          </label>
        </div>
        <p className="num text-sm" aria-live="polite">
          {n ? `${fmtKcal(n.kcal)}kcal · 탄 ${fmt(n.carb)}g · 단 ${fmt(n.prot)}g · 지 ${fmt(n.fat)}g` : '양을 적어 주세요.'}
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          {mode === 'edit' && onRemove && (
            <Button variant="outline" className="h-11" onClick={onRemove}>빼기</Button>
          )}
          <Button className="h-11" onClick={save}>{mode === 'add' ? '추가' : '저장'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
