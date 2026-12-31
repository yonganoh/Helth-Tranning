import { closestCenter, DndContext, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent, type Modifier } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** 길게 누르는 시간. 이보다 짧게 누르면 그냥 누른 것(펼치기 등)이다 */
export const LONG_PRESS_MS = 350

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/** 카드를 길게 눌러 위아래로 끌어 옮긴다. onMove(from, to)는 놓은 자리로 옮길 때 한 번 */
export function SortableCards({ ids, onMove, children }: { ids: string[]; onMove: (from: number, to: number) => void; children: ReactNode }) {
  const press = { activationConstraint: { delay: LONG_PRESS_MS, tolerance: 8 } }
  const sensors = useSensors(useSensor(MouseSensor, press), useSensor(TouchSensor, press))
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from >= 0 && to >= 0) onMove(from, to)
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      onDragStart={() => {
        // 고치던 칸이 있으면 옮기기 전에 그 자리 값으로 저장한다 (옮긴 뒤 다른 줄에 적히지 않게)
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        navigator.vibrate?.(15)
      }}
      onDragEnd={end}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  )
}

/** 끄는 손잡이: 이 값을 길게 누를 곳(카드 머리)에 펼쳐 붙인다 */
export type DragHandle = Record<string, unknown>

export function SortableCard({ id, disabled = false, children }: { id: string; disabled?: boolean; children: (handle: DragHandle) => ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  // 끌기를 마친 직후의 클릭(손을 뗄 때 생기는)은 카드에 전하지 않는다. 펼치기·접기가 같이 일어나지 않게
  const justDragged = useRef(false)
  useEffect(() => {
    if (isDragging) justDragged.current = true
    else if (justDragged.current) {
      const t = setTimeout(() => (justDragged.current = false), 250)
      return () => clearTimeout(t)
    }
  }, [isDragging])
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative', isDragging && 'z-30 rounded-2xl bg-background opacity-95 shadow-2xl ring-2 ring-primary')}
      onClickCapture={e => {
        if (justDragged.current) {
          e.stopPropagation()
          e.preventDefault()
        }
      }}
    >
      {children(listeners ?? {})}
    </div>
  )
}

/** from을 to 자리로 옮겼을 때 다른 자리 번호가 어디로 가는지 */
export function movedIndex(k: number, from: number, to: number): number {
  if (k === from) return to
  if (from < to && k > from && k <= to) return k - 1
  if (from > to && k >= to && k < from) return k + 1
  return k
}
