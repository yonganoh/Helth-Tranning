import { useLiveQuery } from 'dexie-react-hooks'
import { Info, ListChecks, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { useExercisesMap, useSettings } from '@/db/hooks'
import { addExercise, lastItemsMap, matchExercises, routinesFor, visibleExercises } from '@/db/repo'
import { formatDuration, formatWeight } from '@/domain/session'
import type { Exercise, PartId, RecordMode, Routine, SessionItem } from '@/domain/types'
import { ExerciseInfo } from './ExerciseInfo'

function lastText(ex: Exercise, last: SessionItem | undefined): string {
  const first = last?.sets[0]
  if (!first) return '처음'
  if (ex.mode === 'time_distance') {
    return `지난번 ${formatDuration(first.sec ?? 0)}${first.km ? ` · ${first.km}${ex.distanceUnit ?? 'km'}` : ''}`
  }
  if (ex.mode === 'time') return `지난번 ${formatDuration(first.sec ?? 0)}`
  if (ex.mode === 'reps') return `지난번 ${first.reps ?? 0}회`
  if (ex.mode === 'assist_reps') return `지난번 보조 ${formatWeight(first.weight ?? 0)}kg × ${first.reps ?? 0}`
  return `지난번 ${formatWeight(first.weight ?? 0)}kg × ${first.reps ?? 0}`
}

interface Props {
  part: PartId
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (exerciseId: string) => void
  /** 있으면 그 부위 루틴을 맨 위에 보여 준다 */
  onPickRoutine?: (routine: Routine) => void
}

const STRENGTH_MODES: { mode: RecordMode; label: string }[] = [
  { mode: 'weight_reps', label: '무게 × 횟수' },
  { mode: 'assist_reps', label: '보조 무게 × 횟수' },
  { mode: 'reps', label: '횟수만' },
  { mode: 'time', label: '시간' },
]
const CARDIO_MODES: { mode: RecordMode; label: string }[] = [{ mode: 'time_distance', label: '시간·거리' }]

export function ExerciseSheet({ part, open, onOpenChange, onPick, onPickRoutine }: Props) {
  const settings = useSettings()
  const [q, setQ] = useState('')
  const [infoId, setInfoId] = useState<string | null>(null)
  const query = q.trim()
  // 목록은 한 번만 읽고, 검색은 그 안에서 바로 거른다
  const all = useLiveQuery(visibleExercises, [])
  const inPart = useMemo(() => all?.filter(e => e.part === part), [all, part])
  const rows = useMemo(() => (query ? all && matchExercises(all, query) : inPart), [all, inPart, query])
  const partCount = inPart?.length
  const last = useLiveQuery(lastItemsMap, [])
  const exists = rows?.some(e => e.name === query)
  const routines = useLiveQuery(() => routinesFor(part), [part])
  const names = useExercisesMap()
  const showRoutines = onPickRoutine && !query && routines && routines.length > 0

  const addNew = async (mode: RecordMode) => {
    const ex = await addExercise({ name: query, part, mode })
    onPick(ex.id)
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="h-[88dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle>
            {settings.partNames[part]} 종목 {partCount ?? 0}개
          </DrawerTitle>
          <DrawerDescription>검색하면 모든 부위에서 찾습니다. 없는 종목은 검색어로 바로 추가할 수 있습니다.</DrawerDescription>
        </DrawerHeader>
        <div className="relative px-4">
          <Search className="pointer-events-none absolute left-7 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="종목 검색"
            placeholder="종목 검색 (예: 스쿼트, 케틀벨, curl)"
            value={q}
            onChange={e => setQ(e.target.value)}
            className="h-12 border-2 border-primary pl-11 text-base"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1">
          {showRoutines && (
            <section aria-label="루틴" className="mb-2 flex flex-col gap-2 border-b pb-3 pt-2">
              <h3 className="text-xs font-semibold text-muted-foreground">루틴 · 누르면 종목이 한 번에 들어갑니다</h3>
              {routines.map(r => {
                const list = r.exerciseIds.map(id => names.get(id)?.name).filter(Boolean)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onPickRoutine(r)}
                    className="flex min-h-14 items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-left shadow-btn"
                  >
                    <ListChecks className="size-5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.name}</span>{' '}
                      <span className="block truncate text-xs text-muted-foreground">{list.length}종목 · {list.join(' · ')}</span>
                    </span>
                  </button>
                )
              })}
            </section>
          )}
          {rows?.map(ex => (
            <div key={ex.id} className="flex items-stretch border-b">
              <button type="button" onClick={() => onPick(ex.id)} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left">
                <span className="min-w-0">
                  <span className="block">{ex.name}</span>{' '}
                  {ex.nameEn && <span className="block truncate text-xs text-muted-foreground">{ex.nameEn}</span>}
                </span>{' '}
                <span className="num shrink-0 text-sm text-muted-foreground">{lastText(ex, last?.get(ex.id))}</span>
              </button>
              <button type="button" aria-label={`${ex.name} 자세 보기`} onClick={() => setInfoId(ex.id)} className="grid w-11 shrink-0 place-items-center text-muted-foreground">
                <Info className="size-5" aria-hidden />
              </button>
            </div>
          ))}
          {query && rows && rows.length === 0 && <p className="pt-4 text-sm text-muted-foreground">찾는 종목이 없습니다.</p>}
          {query && rows && !exists && (
            <div className="flex flex-col gap-2 pt-4">
              {(part === 'cardio' ? CARDIO_MODES : STRENGTH_MODES).map(m => (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => void addNew(m.mode)}
                  className="flex min-h-12 items-center gap-2 rounded-xl border border-dashed px-3 text-left text-sm font-semibold text-primary"
                >
                  <Plus className="size-4 shrink-0" aria-hidden />
                  <span>"{query}" 새 종목으로 추가 ({m.label})</span>
                </button>
              ))}
              <p className="text-xs text-muted-foreground">{settings.partNames[part]} 부위 종목으로 추가됩니다.</p>
            </div>
          )}
        </div>
      </DrawerContent>
      <ExerciseInfo exerciseId={infoId} onClose={() => setInfoId(null)} />
    </Drawer>
  )
}
