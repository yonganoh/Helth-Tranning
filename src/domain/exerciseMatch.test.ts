import seed from '@/data/exercises.json'
import { similarExercise } from './exerciseMatch'
import type { Exercise, PartId } from './types'

const all = (seed as unknown as Exercise[]).map(e => ({ ...e, custom: false, hidden: false }))
const mine = (name: string, part: PartId): Exercise =>
  ({ id: `custom-${name}`, name, nameEn: null, part, images: [], custom: true, hidden: false, primaryMuscles: [], secondaryMuscles: [] }) as unknown as Exercise
const match = (name: string, part: PartId) => similarExercise(mine(name, part), all)?.name

test('직접 만든 머신 종목과 가장 비슷한 종목을 같은 부위에서 찾는다', () => {
  expect(match('체스트 프레스 머신', 'chest')).toBe('체스트프레스 머신')
  expect(match('시티드 로우 머신', 'back')).toBe('시티드로우')
  expect(match('레그 프레스', 'leg')).toBe('레그프레스')
  expect(match('하이로우 머신', 'back')).toBe('레버리지 하이 로우')
  expect(match('어시스트 풀업', 'back')).toBe('밴드 어시스트 풀업')
  expect(match('핵스쿼트 머신', 'leg')).toBe('핵 스쿼트')
})

test('비슷한 종목이 없으면 고르지 않는다', () => {
  expect(match('우리집 강아지 산책', 'leg')).toBeUndefined()
  expect(match('가', 'leg')).toBeUndefined()
})

test('사진이 있는 종목, 자기 자신이 아닌 종목만 고른다', () => {
  const twin = { ...mine('체스트 프레스 머신', 'chest'), id: 'custom-twin' }
  const found = similarExercise(mine('체스트 프레스 머신', 'chest'), [...all, twin])
  expect(found?.images.length).toBeGreaterThan(0)
})
