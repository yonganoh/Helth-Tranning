import { cardioTotals, exerciseTrend, partCounts, periodStart, recordedExercises, trendUnit } from './stats'
import type { Exercise, Session, SetEntry } from './types'

const ex = (id: string, name: string, part: Exercise['part'], mode: Exercise['mode'] = 'weight_reps'): Exercise => ({
  id, name, nameEn: null, part, mode, restSec: null, featured: true, favorite: false, hidden: false, custom: false, lastUsedAt: null,
  primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null,
})
const bench = ex('bench', '벤치프레스', 'chest')
const fly = ex('fly', '플라이', 'chest')
const squat = ex('squat', '스쿼트', 'leg')
const pullup = ex('pullup', '턱걸이', 'back', 'reps')
const plank = ex('plank', '플랭크', 'core', 'time')
const run = ex('run', '러닝머신', 'cardio', 'time_distance')
const map = new Map([bench, fly, squat, pullup, plank, run].map(e => [e.id, e]))

const w = (weight: number, reps: number, done = true): SetEntry => ({ weight, reps, sec: null, km: null, done })
const t = (sec: number, km: number | null = null): SetEntry => ({ weight: null, reps: null, sec, km, done: true })
let n = 0
const day = (date: string, items: [string, SetEntry[]][], ended = true): Session => ({
  id: `s${n++}`, date, startedAt: n, endedAt: ended ? n + 1 : null, memo: '', stretchPre: [], stretchPost: [],
  items: items.map(([exerciseId, sets]) => ({ exerciseId, sets, memo: '' })),
})

test('기간의 시작 날짜', () => {
  expect(periodStart('2026-11-28', 'week')).toBe('2026-11-22')
  expect(periodStart('2026-11-28', 'month')).toBe('2026-10-30')
  expect(periodStart('2026-11-28', 'quarter')).toBe('2026-08-31')
})

describe('부위별 운동 횟수', () => {
  const sessions = [
    day('2026-11-20', [['bench', [w(60, 10), w(60, 8)]], ['fly', [w(20, 12)]]]),
    day('2026-11-20', [['bench', [w(50, 10)]]]),
    day('2026-11-24', [['bench', [w(60, 10)]], ['squat', [w(80, 8), w(80, 8, false)]]]),
    day('2026-11-27', [['run', [t(1800, 5)]]]),
    day('2026-10-01', [['squat', [w(70, 8)]]]),
    day('2026-11-26', [['squat', [w(90, 5)]]], false),
  ]

  test('운동한 날 수로 세고 세트 수를 같이 준다. 많은 순서다', () => {
    expect(partCounts(sessions, map, '2026-11-01', '2026-11-28')).toEqual([
      { part: 'chest', days: 2, sets: 5 },
      { part: 'leg', days: 1, sets: 1 },
      { part: 'cardio', days: 1, sets: 1 },
    ])
  })

  test('기간 밖, 끝내지 않은 운동, 완료하지 않은 세트는 세지 않는다', () => {
    expect(partCounts(sessions, map, '2026-11-25', '2026-11-28')).toEqual([{ part: 'cardio', days: 1, sets: 1 }])
    expect(partCounts([], map, '2026-11-01', '2026-11-28')).toEqual([])
  })
})

describe('종목 추세', () => {
  test('무게 종목은 날짜별 최고 무게이고, 지금까지의 최고를 넘긴 날에 기록 표시가 붙는다', () => {
    const sessions = [
      day('2026-11-10', [['bench', [w(60, 10), w(62.5, 6)]]]),
      day('2026-11-03', [['bench', [w(55, 10)]]]),
      day('2026-11-17', [['bench', [w(62.5, 8)]]]),
      day('2026-11-24', [['bench', [w(65, 5)]], ['squat', [w(100, 5)]]]),
    ]
    expect(exerciseTrend(sessions, bench)).toEqual([
      { date: '2026-11-03', value: 55, record: false },
      { date: '2026-11-10', value: 62.5, record: true },
      { date: '2026-11-17', value: 62.5, record: false },
      { date: '2026-11-24', value: 65, record: true },
    ])
  })

  test('같은 날 두 번 했으면 그날 최고 하나로 합친다', () => {
    const sessions = [day('2026-11-03', [['bench', [w(55, 10)]]]), day('2026-11-03', [['bench', [w(57.5, 8)]]])]
    expect(exerciseTrend(sessions, bench)).toEqual([{ date: '2026-11-03', value: 57.5, record: false }])
  })

  test('횟수 종목은 최고 횟수, 시간 종목은 최고 시간이다', () => {
    const sessions = [
      day('2026-11-03', [['pullup', [w(0, 8), w(0, 6)]], ['plank', [t(45), t(60)]]]),
      day('2026-11-10', [['pullup', [w(0, 10)]], ['plank', [t(50)]]]),
    ]
    expect(exerciseTrend(sessions, pullup).map(p => p.value)).toEqual([8, 10])
    expect(exerciseTrend(sessions, plank).map(p => [p.value, p.record])).toEqual([[60, false], [50, false]])
  })

  test('유산소는 그날 거리 합계다. 거리를 적지 않은 날은 거리 추세에서 뺀다', () => {
    const withKm = [
      day('2026-11-03', [['run', [t(1800, 5), t(600, 1.5)]]]),
      day('2026-11-10', [['run', [t(1500, null)]]]),
      day('2026-11-17', [['run', [t(1800, 6)]]]),
    ]
    expect(exerciseTrend(withKm, run)).toEqual([
      { date: '2026-11-03', value: 6.5, record: false, sec: 2400, km: 6.5 },
      { date: '2026-11-17', value: 6, record: false, sec: 1800, km: 6 },
    ])
  })

  test('거리를 한 번도 안 적은 유산소는 시간(분) 추세다', () => {
    const timeOnly = [day('2026-11-03', [['run', [t(1800)]]]), day('2026-11-10', [['run', [t(2400)]]])]
    expect(exerciseTrend(timeOnly, run).map(p => [p.value, p.record])).toEqual([[30, false], [40, true]])
  })

  test('기록이 없으면 빈 목록이다', () => {
    expect(exerciseTrend([day('2026-11-03', [['squat', [w(80, 5)]]])], bench)).toEqual([])
  })
})

test('기록이 있는 종목만, 최근에 한 순서로 준다', () => {
  const sessions = [
    day('2026-11-03', [['bench', [w(55, 10)]], ['squat', [w(80, 5)]]]),
    day('2026-11-10', [['squat', [w(85, 5)]], ['gone', [w(10, 10)]]]),
  ]
  expect(recordedExercises(sessions, map).map(e => e.id)).toEqual(['squat', 'bench'])
})

test('유산소 합계는 기간 안의 시간과 거리를 더한다', () => {
  const sessions = [
    day('2026-11-03', [['run', [t(1800, 5)]]]),
    day('2026-11-10', [['run', [t(1200, 3.25)]], ['bench', [w(60, 10)]]]),
    day('2026-10-01', [['run', [t(600, 1)]]]),
  ]
  expect(cardioTotals(sessions, map, '2026-11-01', '2026-11-28')).toEqual({ sec: 3000, km: 8.25, floors: 0, days: 2 })
})

test('층으로 적는 스텝밀은 km에 더하지 않고 따로 센다', () => {
  const step = { ...ex('step', '스텝밀', 'cardio', 'time_distance'), distanceUnit: '층' as const }
  const withStep = new Map([...map, ['step', step]])
  const sessions = [day('2026-11-03', [['run', [t(1800, 5)]], ['step', [t(600, 40)]]])]
  expect(cardioTotals(sessions, withStep, '2026-11-01', '2026-11-28')).toEqual({ sec: 2400, km: 5, floors: 40, days: 1 })
})

test('워밍업 세트는 부위별 세트 수와 추세에서 뺀다', () => {
  const warm: SetEntry = { ...w(120, 3), kind: 'warmup' }
  const sessions = [day('2026-11-20', [['bench', [warm, w(80, 6), w(72.5, 9)]]])]
  expect(partCounts(sessions, map, '2026-11-01', '2026-11-28')).toEqual([{ part: 'chest', days: 1, sets: 2 }])
  expect(exerciseTrend(sessions, bench)).toEqual([{ date: '2026-11-20', value: 80, record: false }])
})

test('보조 무게 종목의 추세는 그날 가장 적은 보조 무게이고, 줄면 기록이다', () => {
  const assist = ex('assist', '어시스트 풀업', 'back', 'assist_reps')
  const pts = exerciseTrend([
    day('2026-12-01', [['assist', [w(30, 8), w(25, 6)]]]),
    day('2026-12-05', [['assist', [w(20, 8)]]]),
    day('2026-12-08', [['assist', [w(22.5, 8)]]]),
  ], assist)
  expect(pts.map(p => [p.value, p.record])).toEqual([[25, false], [20, true], [22.5, false]])
  expect(trendUnit(assist, pts)).toEqual({ label: '보조 무게 (적을수록 좋음)', unit: 'kg' })
})

describe('추정 1RM 추세', () => {
  it('그날 세트 중 가장 큰 추정 1RM, 16회 이상 세트만 한 날은 뺀다', () => {
    const ex = { id: 'b', name: 'b', part: 'chest', mode: 'weight_reps' } as Exercise
    const mk = (date: string, sets: [number, number][]) =>
      ({ id: date, date, startedAt: 0, endedAt: 1, memo: '', stretchPre: [], stretchPost: [], items: [{ exerciseId: 'b', memo: '', sets: sets.map(([weight, reps]) => ({ weight, reps, sec: null, km: null, done: true })) }] }) as unknown as Session
    const pts = exerciseTrend([mk('2026-11-01', [[60, 5], [55, 8]]), mk('2026-11-02', [[30, 20]]), mk('2026-11-03', [[50, 12]])], ex, () => null, 'e1rm')
    expect(pts.map(p => [p.date, p.value])).toEqual([['2026-11-01', 69], ['2026-11-03', 71]])
    expect(pts[1].record).toBe(true)
    expect(trendUnit(ex, pts, false, 'e1rm').label).toBe('추정 1RM')
  })
})
