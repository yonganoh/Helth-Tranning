import { moveItemTo } from '@/db/repo'
import type { SessionItem } from '@/domain/types'
import { movedIndex } from './SortableCards'

const item = (exerciseId: string, superset?: string): SessionItem => ({ exerciseId, sets: [], memo: '', ...(superset ? { superset } : {}) })

function memStore(items: SessionItem[]) {
  const box = { items }
  return { box, update: async (change: (items: SessionItem[]) => SessionItem[]) => void (box.items = change(box.items)) }
}

test('다른 자리 번호가 따라 움직인다', () => {
  // 0을 2로: 1→0, 2→1
  expect([0, 1, 2, 3].map(k => movedIndex(k, 0, 2))).toEqual([2, 0, 1, 3])
  // 3을 1로: 1→2, 2→3
  expect([0, 1, 2, 3].map(k => movedIndex(k, 3, 1))).toEqual([0, 2, 3, 1])
})

test('종목을 놓은 자리로 옮기고, 떨어진 슈퍼세트는 풀린다', async () => {
  const s = memStore([item('A', 'g'), item('B', 'g'), item('C'), item('D')])
  await moveItemTo(s, 3, 0)
  expect(s.box.items.map(i => i.exerciseId)).toEqual(['D', 'A', 'B', 'C'])
  expect(s.box.items.map(i => i.superset)).toEqual([undefined, 'g', 'g', undefined])
  await moveItemTo(s, 1, 3)
  expect(s.box.items.map(i => i.exerciseId)).toEqual(['D', 'B', 'C', 'A'])
  // A가 B와 떨어져 혼자 남은 묶음은 풀린다
  expect(s.box.items.every(i => i.superset === undefined)).toBe(true)
})
