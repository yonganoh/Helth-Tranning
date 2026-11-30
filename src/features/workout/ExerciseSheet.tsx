import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { useSettings } from '@/db/hooks'
import { lastItemsMap, listExercises, searchExercises } from '@/db/repo'
import { formatWeight } from '@/domain/session'
import type { Exercise, PartId, SessionItem } from '@/domain/types'

function lastText(ex: Exercise, last: SessionItem | undefined): string {
  const first = last?.sets[0]
  if (!first) return '처음'
  if (ex.mode === 'reps') return `지난번 ${first.reps ?? 0}회`
  return `지난번 ${formatWeight(first.weight ?? 0)}kg × ${first.reps ?? 0}`
}

interface Props {
  part: PartId
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (exerciseId: string) => void
}

export function ExerciseSheet({ part, open, onOpenChange, onPick }: Props) {
  const settings = useSettings()
  const [q, setQ] = useState('')
  const searching = q.trim() !== ''
  const rows = useLiveQuery(() => (searching ? searchExercises(q) : listExercises(part)), [part, q, searching])
  const last = useLiveQuery(lastItemsMap, [])

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[85dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle>{settings.partNames[part]} 종목</DrawerTitle>
          <DrawerDescription>최근에 한 순서로 보입니다. 다른 부위 종목은 검색으로 찾습니다.</DrawerDescription>
        </DrawerHeader>
        <div className="px-4">
          <Input
            type="search"
            aria-label="종목 검색"
            placeholder="종목 검색 (한글·영어)"
            value={q}
            onChange={e => setQ(e.target.value)}
            className="h-11"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
          {rows && rows.length === 0 && (
            <p className="py-6 text-sm text-muted-foreground">찾는 종목이 없습니다. 설정에서 직접 추가할 수 있습니다.</p>
          )}
          {rows?.map(ex => (
            <button
              key={ex.id}
              type="button"
              onClick={() => onPick(ex.id)}
              className="flex min-h-12 w-full items-center justify-between gap-3 border-b py-3 text-left"
            >
              <span>{ex.name}</span>
              <span className="num shrink-0 text-sm text-muted-foreground">{lastText(ex, last?.get(ex.id))}</span>
            </button>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
