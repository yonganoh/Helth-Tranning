import { muscleFocus, pickStretches, stretchPartsOf } from './stretch'
import type { Exercise, PartId, SessionItem, Stretch, StretchWhen } from './types'

const st = (id: string, part: PartId, when: StretchWhen, extra: Partial<Stretch> = {}): Stretch => ({
  id, name: id, nameEn: null, part, when, sec: 30, images: [], order: 999, pinned: false, custom: false, hidden: false, seedName: null, ...extra,
})
const all = [
  st('leg-pre-1', 'leg', 'pre'), st('leg-pre-2', 'leg', 'pre'), st('leg-pre-3', 'leg', 'pre'), st('leg-pre-4', 'leg', 'pre'), st('leg-pre-5', 'leg', 'pre'),
  st('leg-post-1', 'leg', 'post'), st('leg-post-2', 'leg', 'post'),
  st('chest-pre-1', 'chest', 'pre'), st('chest-post-1', 'chest', 'post'),
  st('sh-pre-1', 'shoulder', 'pre'), st('sh-pre-2', 'shoulder', 'pre'), st('sh-post-hidden', 'shoulder', 'post', { hidden: true }),
]
const ids = (list: Stretch[]) => list.map(s => s.id)

test('그 부위의 운동 전 스트레칭을 정한 수까지만 준다', () => {
  expect(ids(pickStretches(all, ['leg'], 'pre', 4))).toEqual(['leg-pre-1', 'leg-pre-2', 'leg-pre-3', 'leg-pre-4'])
  expect(ids(pickStretches(all, ['leg'], 'post', 3))).toEqual(['leg-post-1', 'leg-post-2'])
})

test('가슴처럼 동작이 적은 부위는 어깨 동작으로 2개까지 채운다', () => {
  expect(ids(pickStretches(all, ['chest'], 'pre', 4))).toEqual(['chest-pre-1', 'sh-pre-1'])
})

test('여러 부위를 한 날은 부위마다 고르고 겹치지 않는다', () => {
  expect(ids(pickStretches(all, ['chest', 'shoulder'], 'pre', 4))).toEqual(['chest-pre-1', 'sh-pre-1', 'sh-pre-2'])
})

test('유산소만 한 날은 하체 스트레칭을 준다', () => {
  expect(ids(pickStretches(all, ['cardio'], 'post', 3))).toEqual(['leg-post-1', 'leg-post-2'])
})

test('숨긴 동작은 빼고, 직접 만든 동작을 먼저 준다', () => {
  const mine = st('my-leg', 'leg', 'post', { custom: true })
  expect(ids(pickStretches([...all, mine], ['leg'], 'post', 2))).toEqual(['my-leg', 'leg-post-1'])
  expect(pickStretches(all, ['shoulder'], 'post', 3)).toEqual([])
})

test('stretchPartsOf는 유산소를 하체로 바꾸고 중복을 없앤다', () => {
  expect(stretchPartsOf(['cardio', 'leg', 'chest', 'cardio'])).toEqual(['leg', 'chest'])
})

test('흔한 동작(순서가 앞선 것)을 먼저 고른다', () => {
  const list = [st('leg-a', 'leg', 'post'), st('leg-common', 'leg', 'post', { order: 1 }), st('leg-b', 'leg', 'post')]
  expect(ids(pickStretches(list, ['leg'], 'post', 2))).toEqual(['leg-common', 'leg-a'])
})

test('전·후 둘 다로 정한 동작은 운동 전에도 후에도 나온다', () => {
  const list = [st('leg-both', 'leg', 'both'), st('leg-post', 'leg', 'post')]
  expect(ids(pickStretches(list, ['leg'], 'pre', 4))).toEqual(['leg-both'])
  expect(ids(pickStretches(list, ['leg'], 'post', 4))).toEqual(['leg-both', 'leg-post'])
})

test('항상 보여 주는 동작은 그날 부위와 상관없이 맨 위에 나온다', () => {
  const list = [st('knee-roll', 'leg', 'pre', { pinned: true }), st('knee-quad', 'leg', 'post', { pinned: true }), st('chest-post', 'chest', 'post')]
  expect(ids(pickStretches(list, ['chest'], 'post', 3))).toEqual(['knee-quad', 'chest-post'])
  expect(ids(pickStretches(list, ['chest'], 'pre', 4))).toEqual(['knee-roll'])
  expect(ids(pickStretches(list, [], 'post', 3))).toEqual(['knee-quad'])
})

test('항상 보여 주는 동작도 숨기면 나오지 않고, 그 부위 개수 제한에는 들어가지 않는다', () => {
  const list = [
    st('pin-hidden', 'leg', 'post', { pinned: true, hidden: true }), st('pin', 'leg', 'post', { pinned: true }),
    st('leg-1', 'leg', 'post'), st('leg-2', 'leg', 'post'), st('leg-3', 'leg', 'post'),
  ]
  expect(ids(pickStretches(list, ['leg'], 'post', 2))).toEqual(['pin', 'leg-1', 'leg-2'])
})

describe('그날 한 운동의 근육에 맞춰 고른다', () => {
  const ex = (id: string, part: PartId, primary: string[], secondary: string[] = []) =>
    ({ id, part, primaryMuscles: primary, secondaryMuscles: secondary }) as Exercise
  const exercises = new Map([
    ['rdl', ex('rdl', 'leg', ['hamstrings'], ['glutes', 'lower back'])],
    ['ext', ex('ext', 'leg', ['quadriceps'])],
    ['bench', ex('bench', 'chest', ['chest'], ['triceps'])],
  ])
  const item = (exerciseId: string, main = false): SessionItem => ({ exerciseId, memo: '', sets: [], ...(main ? { main: true } : {}) })
  const legPost = [
    st('quad', 'leg', 'post', { order: 1, muscles: ['quadriceps'] }),
    st('calf', 'leg', 'post', { order: 2, muscles: ['calves'] }),
    st('glute', 'leg', 'post', { order: 50, muscles: ['glutes', 'adductors'] }),
    st('ham', 'leg', 'post', { order: 99, muscles: ['hamstrings', 'calves'] }),
    st('lowback', 'back', 'post', { order: 3, muscles: ['lower back', 'glutes'] }),
    st('chest', 'chest', 'post', { order: 0, muscles: ['chest', 'shoulders'] }),
    st('pin', 'leg', 'post', { pinned: true, muscles: ['calves'] }),
  ]

  test('메인 종목(루마니안 데드리프트)의 주 근육 햄스트링 스트레칭이 맨 앞. 허리처럼 다른 부위로 분류된 동작도 고른다', () => {
    const focus = muscleFocus([item('ext'), item('rdl', true)], exercises)
    expect(ids(pickStretches(legPost, ['leg'], 'post', 3, focus))).toEqual(['pin', 'ham', 'quad', 'lowback'])
  })

  test('메인이 없으면 종목마다 같은 무게로 본다', () => {
    const focus = muscleFocus([item('ext'), item('rdl')], exercises)
    expect(ids(pickStretches(legPost, ['leg'], 'post', 2, focus)).slice(1)).toEqual(['quad', 'ham'])
  })

  test('그날 하지 않은 근육(종아리) 동작은 고르지 않는다', () => {
    const focus = muscleFocus([item('rdl', true)], exercises)
    expect(ids(pickStretches(legPost, ['leg'], 'post', 3, focus))).not.toContain('calf')
  })

  test('맞는 동작이 모자라면 부위 기준으로 채운다', () => {
    const focus = muscleFocus([item('bench', true)], exercises)
    expect(ids(pickStretches(legPost, ['chest'], 'post', 3, focus))).toEqual(['pin', 'chest'])
    expect(ids(pickStretches(legPost, ['leg'], 'post', 2, muscleFocus([], exercises)))).toEqual(['pin', 'quad', 'calf'])
  })
})
