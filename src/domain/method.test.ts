import { backoffWeight, buildSets, DEFAULT_METHOD_CONFIG, e1rm, recommend, roundToStep, workingSets } from './method'
import type { SessionItem, SetEntry, SetKind } from './types'

const set = (weight: number, reps: number, kind?: SetKind, done = true): SetEntry => ({ weight, reps, sec: null, km: null, done, kind })
const item = (sets: SetEntry[], method?: SessionItem['method']): SessionItem => ({ exerciseId: 'bench', sets, memo: '', ...(method ? { method } : {}) })
const tb = (sets: SetEntry[]) => item(sets, 'top_backoff')
const cfg = DEFAULT_METHOD_CONFIG

test('무게 반올림과 추정 1회 최대 무게', () => {
  expect(roundToStep(81.4, 2.5)).toBe(82.5)
  expect(roundToStep(81.2, 2.5)).toBe(80)
  expect(roundToStep(81.2, 0)).toBe(81.2)
  expect(Math.round(e1rm(100, 4))).toBe(113)
  expect(e1rm(100, 1)).toBe(100)
})

test('백오프 무게는 탑세트 횟수에 따라 달라진다', () => {
  expect(backoffWeight(100, 4, cfg, 2.5)).toBe(82.5)
  expect(backoffWeight(100, 5, cfg, 2.5)).toBe(85)
  expect(backoffWeight(100, 6, cfg, 2.5)).toBe(87.5)
  expect(backoffWeight(100, 8, cfg, 2.5)).toBe(90)
})

test('백오프 무게는 탑세트보다 무거워지지 않는다', () => {
  expect(backoffWeight(60, 15, cfg, 2.5)).toBe(60)
  expect(backoffWeight(60, 12, { ...cfg, backoffPct: 120 }, 2.5)).toBe(60)
})

test('워밍업 세트는 기록 세트에서 빠진다', () => {
  expect(workingSets([set(40, 8, 'warmup'), set(80, 6, 'top'), set(70, 9, 'backoff')])).toHaveLength(2)
})

describe('탑세트 + 백오프 추천', () => {
  const rec = (...history: SessionItem[]) => recommend('top_backoff', cfg, history, 2.5)

  test('기록이 없으면 추천하지 않는다', () => {
    expect(rec()).toEqual({ action: 'first', weight: null, reason: '처음 하는 종목이라 추천할 기록이 없습니다. 탑세트 무게를 넣어 주세요.' })
  })

  test('탑세트가 8회를 채우면 올린다', () => {
    expect(rec(tb([set(40, 8, 'warmup'), set(80, 8, 'top'), set(72.5, 9, 'backoff')]))).toEqual({
      action: 'up', weight: 82.5, reason: '지난번 탑세트 80kg × 8회로 목표(8회)를 채워서 2.5kg 올립니다.',
    })
  })

  test('범위 안이면 유지한다', () => {
    expect(rec(tb([set(80, 6, 'top')]))).toEqual({
      action: 'keep', weight: 80, reason: '지난번 탑세트 80kg × 6회. 8회를 채울 때까지 같은 무게로 횟수를 늘립니다.',
    })
  })

  test('한 번 4회를 못 채운 것으로는 내리지 않는다', () => {
    expect(rec(tb([set(80, 3, 'top')]), tb([set(80, 5, 'top')])).action).toBe('keep')
  })

  test('두 번 연속 4회를 못 채우면 내린다', () => {
    expect(rec(tb([set(80, 3, 'top')]), tb([set(80, 3, 'top')]))).toEqual({
      action: 'down', weight: 77.5, reason: '두 번 연속 탑세트가 4회에 못 미쳐서 2.5kg 내립니다.',
    })
  })

  test('다른 방식으로 한 기록뿐이면 그 기록에서 탑세트 무게를 환산한다', () => {
    // 60kg × 10회 → 추정 최대 80kg → 6회쯤 할 수 있는 무게
    expect(rec(item([set(60, 10), set(60, 10), set(60, 9)]))).toEqual({
      action: 'estimate', weight: 67.5, reason: '탑세트 + 백오프로 한 기록이 없어, 지난 기록 60kg × 10회에서 환산했습니다.',
    })
  })

  test('탑세트를 건너뛴 날은 건너뛰고 그 전 기록을 본다', () => {
    const skipped = tb([set(80, 8, 'backoff'), set(80, 8, 'backoff')])
    expect(rec(skipped, tb([set(100, 6, 'top')])).weight).toBe(100)
  })

  test('무게를 낮춘 뒤 한 번 못 채운 것으로는 또 내리지 않는다', () => {
    expect(rec(tb([set(100, 3, 'top')]), tb([set(105, 3, 'top')]))).toMatchObject({ action: 'keep', weight: 100 })
  })

  test('완료하지 않은 세트와 워밍업은 보지 않는다', () => {
    expect(rec(tb([set(100, 8, 'warmup'), set(80, 6, 'top'), set(90, 8, 'top', false)])).weight).toBe(80)
  })
})

describe('다른 운동법 추천', () => {
  test('기본 세트: 모든 세트가 12회를 채우면 올리고, 아니면 유지', () => {
    expect(recommend('straight', cfg, [item([set(60, 12), set(60, 12), set(60, 12)], 'straight')], 2.5)).toMatchObject({ action: 'up', weight: 62.5 })
    expect(recommend('straight', cfg, [item([set(60, 12), set(60, 11), set(60, 9)], 'straight')], 2.5)).toMatchObject({ action: 'keep', weight: 60 })
  })

  test('기본 세트: 두 번 연속 8회를 못 채운 세트가 있으면 내린다', () => {
    const weak = item([set(60, 9), set(60, 7), set(60, 6)], 'straight')
    expect(recommend('straight', cfg, [weak, weak], 2.5)).toMatchObject({ action: 'down', weight: 57.5 })
  })

  test('드랍세트: 드랍 전 본 세트만 본다', () => {
    const last = item([set(60, 12), set(60, 12), set(47.5, 6, 'drop'), set(37.5, 5, 'drop')], 'drop')
    expect(recommend('drop', cfg, [last], 2.5)).toMatchObject({ action: 'up', weight: 62.5 })
  })

  test('피라미드: 가장 무거운 세트가 6회를 채우면 올린다', () => {
    const last = item([set(60, 12), set(70, 10), set(80, 8), set(90, 6)], 'pyramid')
    expect(recommend('pyramid', cfg, [last], 2.5)).toMatchObject({ action: 'up', weight: 92.5 })
  })

  test('5×5: 다섯 세트 모두 5회를 채워야 올린다', () => {
    expect(recommend('five_by_five', cfg, [item([1, 2, 3, 4, 5].map(() => set(100, 5)), 'five_by_five')], 2.5)).toMatchObject({ action: 'up', weight: 102.5 })
    expect(recommend('five_by_five', cfg, [item([set(100, 5), set(100, 5), set(100, 4), set(100, 4)], 'five_by_five')], 2.5)).toMatchObject({ action: 'keep', weight: 100 })
  })

  test('레스트-포즈: 세 번의 횟수 합이 목표(20회)를 넘으면 올린다', () => {
    const last = item([set(60, 12), set(60, 5, 'rest_pause'), set(60, 4, 'rest_pause')], 'rest_pause')
    expect(recommend('rest_pause', cfg, [last], 2.5)).toMatchObject({ action: 'up', weight: 62.5 })
    expect(recommend('rest_pause', cfg, [item([set(60, 10), set(60, 4, 'rest_pause'), set(60, 3, 'rest_pause')], 'rest_pause')], 2.5)).toMatchObject({ action: 'keep' })
  })

  test('메인이 아니던 날의 보통 기록은 기본 세트 기록으로 본다', () => {
    expect(recommend('straight', cfg, [item([set(60, 12), set(60, 12), set(60, 12)])], 2.5)).toMatchObject({ action: 'up', weight: 62.5 })
  })

  test('탑세트 + 백오프로 한 기록을 기본 세트로 바꾸면 그대로 쓰지 않고 환산한다', () => {
    const last = tb([set(100, 8, 'top'), set(90, 8, 'backoff'), set(90, 8, 'backoff')])
    // 추정 최대 126.7kg → 10회쯤 할 수 있는 무게
    expect(recommend('straight', cfg, [last], 2.5)).toMatchObject({ action: 'estimate', weight: 95 })
    expect(recommend('rest_pause', cfg, [last], 2.5).action).toBe('estimate')
  })

  test('내릴 때도 한 단계 아래로는 내려가지 않는다', () => {
    const weak = item([set(2.5, 5), set(2.5, 5)], 'straight')
    expect(recommend('straight', cfg, [weak, weak], 2.5)).toMatchObject({ action: 'down', weight: 2.5 })
  })
})

describe('운동법대로 세트 짜기', () => {
  const shape = (sets: SetEntry[]) => sets.map(s => [s.kind ?? 'normal', s.weight, s.reps])

  test('탑세트 + 백오프: 워밍업 2, 탑 1, 백오프 2', () => {
    expect(shape(buildSets('top_backoff', cfg, 100, 2.5))).toEqual([
      ['warmup', 50, 8], ['warmup', 70, 5], ['top', 100, 8], ['backoff', 90, 8], ['backoff', 90, 8],
    ])
    expect(buildSets('top_backoff', cfg, 100, 2.5).every(s => !s.done)).toBe(true)
    // 자동으로 계산한 백오프라는 표시. 손으로 고치면 지워져 다시 계산하지 않는다
    expect(buildSets('top_backoff', cfg, 100, 2.5).filter(s => s.auto).map(s => s.kind)).toEqual(['backoff', 'backoff'])
  })

  test('워밍업을 끄면 탑세트부터 시작한다', () => {
    expect(shape(buildSets('top_backoff', { ...cfg, warmup: false }, 100, 2.5))[0]).toEqual(['top', 100, 8])
  })

  test('기본 세트, 5×5', () => {
    expect(shape(buildSets('straight', cfg, 60, 2.5))).toEqual([['normal', 60, 12], ['normal', 60, 12], ['normal', 60, 12]])
    expect(shape(buildSets('five_by_five', cfg, 100, 2.5))).toEqual([1, 2, 3, 4, 5].map(() => ['normal', 100, 5]))
  })

  test('드랍세트: 본 세트 2개 뒤에 20%씩 낮춘 드랍 2개', () => {
    expect(shape(buildSets('drop', cfg, 60, 2.5))).toEqual([['normal', 60, 12], ['normal', 60, 12], ['drop', 47.5, 12], ['drop', 37.5, 12]])
  })

  test('피라미드: 무게는 오르고 횟수는 준다', () => {
    expect(shape(buildSets('pyramid', cfg, 100, 2.5))).toEqual([['normal', 70, 12], ['normal', 80, 10], ['normal', 90, 8], ['normal', 100, 6]])
  })

  test('레스트-포즈: 본 세트 1개와 짧게 쉬고 하는 세트 2개', () => {
    expect(shape(buildSets('rest_pause', cfg, 60, 2.5))).toEqual([['normal', 60, 12], ['rest_pause', 60, 4], ['rest_pause', 60, 4]])
  })
})
