import { describe, expect, it } from 'vitest'
import { groupOf, linkWithNext, normalizeSupersets, supersetLabels, supersetStep, unlinkGroup } from './superset'
import type { SessionItem } from './types'

const item = (id: string, done: boolean[] = [false, false, false], superset?: string): SessionItem => ({
  exerciseId: id, memo: '', sets: done.map(d => ({ weight: 50, reps: 10, sec: null, km: null, done: d })), ...(superset ? { superset } : {}),
})

describe('묶기와 풀기', () => {
  it('아래 종목과 묶고, 이미 묶인 묶음에 더하고, 통째로 푼다', () => {
    let items = [item('a'), item('b'), item('c'), item('d')]
    items = linkWithNext(items, 0)
    expect(groupOf(items, 1)).toEqual([0, 1])
    expect(supersetLabels(items)).toEqual(['A1', 'A2', null, null])
    items = linkWithNext(items, 1)
    expect(groupOf(items, 0)).toEqual([0, 2])
    expect(supersetLabels(items)).toEqual(['A1', 'A2', 'A3', null])
    items = unlinkGroup(items, 2)
    expect(items.every(it => it.superset === undefined)).toBe(true)
  })

  it('두 묶음은 A, B로 나뉜다', () => {
    let items = [item('a'), item('b'), item('c'), item('d')]
    items = linkWithNext(linkWithNext(items, 0), 2)
    expect(supersetLabels(items)).toEqual(['A1', 'A2', 'B1', 'B2'])
  })

  it('옮기거나 지워서 혼자 남은 표시는 지우고, 떨어진 같은 표시는 다른 묶음이 된다', () => {
    expect(normalizeSupersets([item('a', [], 'x'), item('b')]).map(i => i.superset)).toEqual([undefined, undefined])
    const split = normalizeSupersets([item('a', [], 'x'), item('b', [], 'x'), item('c'), item('d', [], 'x'), item('e', [], 'x')])
    expect(split[0].superset).toBe('x')
    expect(split[3].superset).not.toBe('x')
    expect(split[3].superset).toBe(split[4].superset)
    const same = [item('a', [], 'x'), item('b', [], 'x')]
    expect(normalizeSupersets(same)).toBe(same)
  })
})

describe('번갈아 하기', () => {
  it('A1 1세트 → 쉬지 않고 A2 1세트 → 쉬고 A1 2세트', () => {
    const items = [item('a', [true, false, false], 'x'), item('b', [false, false, false], 'x'), item('c')]
    expect(supersetStep(items, 0, 0)).toEqual({ rest: false, open: 1 })
    const after = [item('a', [true, false, false], 'x'), item('b', [true, false, false], 'x'), item('c')]
    expect(supersetStep(after, 1, 0)).toEqual({ rest: true, open: 0 })
  })
  it('세트 수가 다르면 남은 종목만 이어 하고, 다 끝나면 묶음 밖으로', () => {
    const items = [item('a', [true, true, true], 'x'), item('b', [true, true], 'x')]
    expect(supersetStep(items, 0, 2)).toEqual({ rest: true, open: null })
    const uneven = [item('a', [true, true], 'x'), item('b', [true, false, false], 'x')]
    expect(supersetStep(uneven, 0, 1)).toEqual({ rest: false, open: 1 })
  })
})
