import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { db } from '@/db/db'
import { ensureSeeded } from '@/db/repo'
import type { Session } from '@/domain/types'

export const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
export const SQUAT = 'Barbell_Squat'
export const ROW = 'Bent_Over_Barbell_Row'
export const CRUNCH = 'Crunches'

export async function resetDb() {
  await db.delete()
  await db.open()
  await ensureSeeded()
}

/** 끝난 운동 한 건을 넣는다. sets: [무게, 횟수][] */
export async function seedFinished(
  date: string,
  items: [exerciseId: string, sets: [number | null, number][]][],
  minutes = 30,
): Promise<Session> {
  const [y, m, d] = date.split('-').map(Number)
  const startedAt = new Date(y, m - 1, d, 10).getTime()
  const s: Session = {
    id: crypto.randomUUID(), date, startedAt, endedAt: startedAt + minutes * 60000, memo: '', stretchPre: [], stretchPost: [],
    items: items.map(([exerciseId, sets]) => ({
      exerciseId, memo: '', sets: sets.map(([weight, reps]) => ({ weight, reps, sec: null, km: null, done: true })),
    })),
  }
  await db.sessions.add(s)
  return s
}

function Where() {
  const loc = useLocation()
  return <output data-testid="location">{loc.pathname + loc.search}</output>
}

/** 라우터 안에서 그린다. 현재 주소는 data-testid="location"으로 읽는다 */
export function renderAt(ui: ReactElement, at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="*" element={ui} />
      </Routes>
      <Where />
    </MemoryRouter>,
  )
}
