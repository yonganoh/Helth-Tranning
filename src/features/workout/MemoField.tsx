import { Check } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * 종목 메모. 고치면 「저장」「취소」, 저장된 메모에는 「저장됨」과 「삭제」, 지운 뒤에는 「되돌리기」가 나온다.
 * 저장을 누르지 않고 다른 곳을 눌러도 적은 글을 잃지 않게 저장한다. 「저장됨」은 저장소에 실제로 들어간 값일 때만 보인다
 */
export function MemoField({ saved, onSave }: { saved: string; onSave: (memo: string) => void }) {
  const [draft, setDraft] = useState(saved)
  // 저장된 메모가 바뀌면(순서를 바꿔 다른 기록이 이 자리에 오면) 칸을 맞춘다
  const [synced, setSynced] = useState(saved)
  const [deleted, setDeleted] = useState<string | null>(null)
  if (saved !== synced) {
    setSynced(saved)
    setDraft(saved)
    if (saved) setDeleted(null)
  }
  const dirty = draft.trim() !== saved.trim()
  const save = () => {
    const next = draft.trim()
    setDraft(next)
    if (next !== saved) onSave(next)
  }
  // 버튼을 누를 때 글자 칸의 포커스가 먼저 풀려 저장되지 않게 한다 (취소가 취소로 남게)
  const keepFocus = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() }

  return (
    <div
      className="flex flex-col gap-2"
      onBlur={e => {
        if (dirty && !e.currentTarget.contains(e.relatedTarget)) save()
      }}
    >
      <Input
        aria-label="종목 메모"
        placeholder="메모 (선택)"
        value={draft}
        enterKeyHint="done"
        onChange={e => {
          setDraft(e.target.value)
          setDeleted(null)
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          save()
          e.currentTarget.blur()
        }}
        className="h-11"
      />
      {dirty ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-11" aria-label="메모 취소" {...keepFocus} onClick={() => setDraft(saved)}>취소</Button>
          <Button className="h-11" aria-label="메모 저장" {...keepFocus} onClick={save}>저장</Button>
        </div>
      ) : saved ? (
        <div className="flex items-center justify-between gap-2">
          <span role="status" className="flex items-center gap-1 pl-1 text-sm text-emerald-700 dark:text-emerald-400">
            <Check className="size-4" aria-hidden />메모 저장됨
          </span>
          <Button
            variant="outline"
            className="h-11"
            aria-label="메모 삭제"
            onClick={() => {
              setDeleted(saved)
              onSave('')
            }}
          >
            삭제
          </Button>
        </div>
      ) : deleted !== null && (
        <div className="flex items-center justify-between gap-2">
          <span role="status" className="pl-1 text-sm text-muted-foreground">메모를 지웠습니다</span>
          <Button variant="outline" className="h-11" aria-label="메모 되돌리기" onClick={() => onSave(deleted)}>되돌리기</Button>
        </div>
      )}
    </div>
  )
}
