import { dateKey } from '@/domain/date'
import type { Session } from '@/domain/types'
import { exportBackup, importBackup, lastBackupAt, markBackedUp } from './backup'
import { addMeal, addMealItem, mealsOn, saveMyFood, toggleFavorite } from './diet'
import { getDietTarget, saveDietTarget } from './dietTarget'
import { db } from './db'
import {
  addExercise, setExerciseImageFrom, addItem, allExercisesMap, deleteSession, ensureSeeded, finishSession, getActiveSession, getSettings,
  addBodyMetric, addStretch, createSessionOn, recentItemsFor, setMainItem, allBodyEntries, allStretches, lastItemFor, listBodyMetrics, setBodyEntry, updateBodyMetric, lastItemsMap, listExercises, matchExercises, updateStretch, saveSession, searchExercises, sessionsBetween, sessionsOn, startSession, updateExercise,
  updateSettings, moveItem, removeItem,
} from './repo'

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
const SQUAT = 'Barbell_Squat'
const T0 = new Date(2026, 10, 28, 10, 0).getTime()

beforeEach(async () => {
  await db.delete()
  await db.open()
  await ensureSeeded()
})

async function completeSets(s: Session, itemIndex: number, values: [number, number][]): Promise<Session> {
  s.items[itemIndex].sets = values.map(([weight, reps]) => ({ weight, reps, sec: null, km: null, done: true }))
  await saveSession(s)
  return s
}

test('ensureSeeded를 두 번 불러도 종목이 늘지 않는다', async () => {
  const before = await db.exercises.count()
  await ensureSeeded()
  expect(before).toBeGreaterThan(500)
  expect(await db.exercises.count()).toBe(before)
})

test('진행 중인 운동은 다시 열어도 남아 있다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, BENCH)
  expect((await getActiveSession())?.items).toHaveLength(1)
  expect((await startSession(T0 + 1000)).id).toBe(s.id)
})

test('자정을 넘겨 끝내도 날짜는 시작한 날이다', async () => {
  const s = await startSession(new Date(2026, 10, 28, 23, 30).getTime())
  await completeSets(await addItem(s.id, BENCH), 0, [[60, 10]])
  expect(await finishSession(s.id, new Date(2026, 10, 29, 0, 20).getTime())).toBe('saved')
  expect(await sessionsOn('2026-11-28')).toHaveLength(1)
  expect(await sessionsOn('2026-11-29')).toHaveLength(0)
  expect(await getActiveSession()).toBeUndefined()
})

test('완료 세트가 없으면 끝낼 때 버린다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, BENCH)
  expect(await finishSession(s.id, T0 + 60000)).toBe('discarded')
  expect(await sessionsOn(dateKey(T0))).toHaveLength(0)
  expect(await db.sessions.count()).toBe(0)
})

test('끝낼 때 완료하지 않은 세트와 종목은 뺀다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, BENCH)
  const withTwo = await addItem(s.id, SQUAT)
  withTwo.items[0].sets[0] = { weight: 60, reps: 10, sec: null, km: null, done: true }
  await saveSession(withTwo)
  await finishSession(s.id, T0 + 60000)
  const [saved] = await sessionsOn(dateKey(T0))
  expect(saved.items).toHaveLength(1)
  expect(saved.items[0].sets).toHaveLength(1)
})

test('다음에 같은 종목을 고르면 지난번 값이 깔린다', async () => {
  const s = await startSession(T0)
  await completeSets(await addItem(s.id, BENCH), 0, [[60, 10], [60, 10]])
  await finishSession(s.id, T0 + 60000)
  expect((await lastItemFor(BENCH))?.sets).toHaveLength(2)
  const next = await addItem((await startSession(T0 + 86_400_000)).id, BENCH)
  expect(next.items[0].sets.map(x => [x.weight, x.reps, x.done])).toEqual([[60, 10, false], [60, 10, false]])
})

test('지난번 값은 가장 최근에 끝낸 운동에서 가져온다', async () => {
  const a = await startSession(T0)
  await completeSets(await addItem(a.id, BENCH), 0, [[50, 10]])
  await finishSession(a.id, T0 + 1000)
  const b = await startSession(T0 + 86_400_000)
  await completeSets(await addItem(b.id, BENCH), 0, [[55, 8]])
  await finishSession(b.id, T0 + 86_401_000)
  expect((await lastItemFor(BENCH))?.sets[0].weight).toBe(55)
})

test('숨긴 종목은 목록에 없지만 지도에는 있다', async () => {
  await updateExercise(BENCH, { hidden: true })
  expect((await listExercises('chest')).some(e => e.id === BENCH)).toBe(false)
  expect((await allExercisesMap()).get(BENCH)?.name).toBe('벤치프레스')
})

test('목록은 자주 쓰는 종목이 먼저, 방금 쓴 종목이 맨 위다', async () => {
  const before = await listExercises('chest')
  expect(before[0].featured).toBe(true)
  const s = await startSession(T0)
  await addItem(s.id, 'Cable_Crossover')
  expect((await listExercises('chest'))[0].id).toBe('Cable_Crossover')
})

test('즐겨찾기는 방금 쓴 종목보다 위다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, 'Cable_Crossover')
  await updateExercise('Dumbbell_Flyes', { favorite: true })
  expect((await listExercises('chest'))[0].id).toBe('Dumbbell_Flyes')
})

test('검색은 한글과 영어 이름 모두 찾는다', async () => {
  expect((await searchExercises('벤치')).some(e => e.id === BENCH)).toBe(true)
  expect((await searchExercises('bench press')).some(e => e.id === BENCH)).toBe(true)
  expect(await searchExercises('   ')).toEqual([])
})

test('직접 추가한 종목은 그 부위 목록에 나온다', async () => {
  const e = await addExercise({ name: '머신 플라이', part: 'chest', mode: 'weight_reps' })
  expect(e.custom).toBe(true)
  expect((await listExercises('chest')).some(x => x.id === e.id)).toBe(true)
})

test('sessionsBetween은 끝난 운동만 날짜 범위로 준다', async () => {
  const a = await startSession(T0)
  await completeSets(await addItem(a.id, BENCH), 0, [[60, 10]])
  await finishSession(a.id, T0 + 1000)
  await startSession(T0 + 5000)
  expect(await sessionsBetween('2026-11-01', '2026-11-30')).toHaveLength(1)
  expect(await sessionsBetween('2026-12-01', '2026-12-31')).toHaveLength(0)
})

test('운동을 지울 수 있다', async () => {
  const a = await startSession(T0)
  await completeSets(await addItem(a.id, BENCH), 0, [[60, 10]])
  await finishSession(a.id, T0 + 1000)
  await deleteSession(a.id)
  expect(await sessionsOn(dateKey(T0))).toHaveLength(0)
})

test('설정 기본값과 부분 수정', async () => {
  expect((await getSettings()).restDefaultSec).toBe(90)
  const next = await updateSettings({ restDefaultSec: 120 })
  expect(next.restDefaultSec).toBe(120)
  expect(next.weightStep).toBe(2.5)
  expect((await getSettings()).restDefaultSec).toBe(120)
})

test('lastItemsMap은 종목마다 가장 최근 기록을 한 번에 준다', async () => {
  const a = await startSession(T0)
  await completeSets(await addItem(a.id, BENCH), 0, [[50, 10]])
  await finishSession(a.id, T0 + 1000)
  const b = await startSession(T0 + 86_400_000)
  const withBench = await addItem(b.id, BENCH)
  await completeSets(withBench, 0, [[55, 8]])
  await completeSets(await addItem(b.id, SQUAT), 1, [[80, 5]])
  await finishSession(b.id, T0 + 86_401_000)
  const m = await lastItemsMap()
  expect(m.get(BENCH)?.sets[0].weight).toBe(55)
  expect(m.get(SQUAT)?.sets[0].weight).toBe(80)
  expect(m.has('Cable_Crossover')).toBe(false)
})

describe('종목 데이터 갱신', () => {
  const legacy = {
    id: 'Incline_Dumbbell_Flyes', name: 'Incline Dumbbell Flyes', nameEn: 'Incline Dumbbell Flyes', part: 'chest', mode: 'weight_reps',
    restSec: 120, featured: false, favorite: true, hidden: false, custom: false, lastUsedAt: 123,
  }
  // 이전 버전이 저장해 둔 모양(근육·사진·seedName 없음)으로 되돌린다
  async function installLegacy(rows: object[]) {
    await db.exercises.clear()
    await db.kv.delete('seedSignature')
    await db.exercises.bulkAdd(rows as never[])
  }

  test('이전에 설치된 영어 이름 종목이 한글 이름과 근육·사진 정보를 받는다', async () => {
    await installLegacy([legacy])
    await ensureSeeded()
    const e = await db.exercises.get('Incline_Dumbbell_Flyes')
    expect(e?.name).toBe('인클라인 덤벨 플라이')
    expect(e?.primaryMuscles).toEqual(['chest'])
    expect(e?.images).toHaveLength(2)
  })

  test('쉬는 시간·즐겨찾기·숨김·사용 기록은 그대로 둔다', async () => {
    await installLegacy([{ ...legacy, hidden: true }])
    await ensureSeeded()
    const e = await db.exercises.get('Incline_Dumbbell_Flyes')
    expect([e?.restSec, e?.favorite, e?.hidden, e?.lastUsedAt]).toEqual([120, true, true, 123])
  })

  test('사용자가 고친 이름은 바꾸지 않는다', async () => {
    await installLegacy([{ ...legacy, name: '내 플라이' }])
    await ensureSeeded()
    expect((await db.exercises.get('Incline_Dumbbell_Flyes'))?.name).toBe('내 플라이')
  })

  test('직접 만든 종목은 남고 빠진 칸만 채워진다', async () => {
    await installLegacy([{ ...legacy, id: 'custom-1', name: '머신 플라이', nameEn: null, custom: true }])
    await ensureSeeded()
    const e = await db.exercises.get('custom-1')
    expect(e?.name).toBe('머신 플라이')
    // 빠져 있던 사진은 비슷한 종목(펙덱 플라이) 것으로 채운다
    expect(e).toMatchObject({ images: ['Butterfly/0.jpg', 'Butterfly/1.jpg'], imageFrom: 'Butterfly' })
    expect(await db.exercises.count()).toBeGreaterThan(700)
  })

  test('데이터가 그대로면 다시 쓰지 않는다', async () => {
    await updateExercise(BENCH, { name: '바뀐 이름' })
    await db.exercises.update(BENCH, { seedName: '바뀐 이름' }) // 갱신이 다시 돌면 한글 이름으로 되돌아갈 상태
    await ensureSeeded()
    expect((await db.exercises.get(BENCH))?.name).toBe('바뀐 이름')
  })
})

test('matchExercises는 읽어 둔 목록에서 한글·영어 이름으로 거르고 50개까지만 준다', async () => {
  const rows = await listExercises('chest')
  expect(matchExercises(rows, 'bench press').some(e => e.id === BENCH)).toBe(true)
  expect(matchExercises(rows, '벤치').some(e => e.id === BENCH)).toBe(true)
  expect(matchExercises(rows, '  ')).toEqual([])
  expect(matchExercises(rows, '프레스').length).toBeLessThanOrEqual(50)
})

test('이전에 설치된 스트레칭에도 무릎 관리 고정이 켜지고, 사용자가 끈 것은 그대로다', async () => {
  const legacy = await db.stretches.toArray()
  await db.stretches.clear()
  await db.stretches.bulkAdd(legacy.map(({ pinned: _pinned, ...rest }) => rest as never))
  await db.kv.delete('seedSignature')
  await ensureSeeded()
  expect((await db.stretches.get('Quad_Stretch'))?.pinned).toBe(true)
  await updateStretch('Quad_Stretch', { pinned: false })
  await db.kv.delete('seedSignature')
  await ensureSeeded()
  expect((await db.stretches.get('Quad_Stretch'))?.pinned).toBe(false)
})

describe('유산소와 시간 종목', () => {
  test('유산소 종목 4개가 기본으로 들어 있다', async () => {
    const rows = await listExercises('cardio')
    expect(rows.map(e => e.name).sort()).toEqual(['러닝머신', '사이클', '스텝밀', '야외 러닝'])
    expect(rows.every(e => e.mode === 'time_distance')).toBe(true)
  })

  test('플랭크 같은 시간 종목이 목록에 나온다', async () => {
    expect((await listExercises('core')).find(e => e.id === 'Plank')?.mode).toBe('time')
  })

  test('이전에 설치된 폰에도 유산소 종목이 추가된다', async () => {
    await db.exercises.where('part').equals('cardio').delete()
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    expect(await listExercises('cardio')).toHaveLength(4)
  })

  test('유산소를 고르면 빈 한 줄로 시작한다', async () => {
    const s = await addItem((await startSession(T0)).id, 'cardio-treadmill')
    expect(s.items[0].sets).toEqual([{ weight: null, reps: null, sec: 0, km: null, done: false }])
  })
})

describe('스트레칭 목록', () => {
  test('스트레칭 136개가 들어 있다', async () => {
    const all = await allStretches()
    expect(all).toHaveLength(136)
    expect(all.find(s => s.id === 'Arm_Circles')).toMatchObject({ name: '팔 돌리기', part: 'shoulder', when: 'pre', sec: 30, hidden: false })
  })

  test('이전에 설치된 폰에도 스트레칭이 추가된다', async () => {
    await db.stretches.clear()
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    expect(await db.stretches.count()).toBe(136)
  })

  test('시간·전후 구분·이름을 바꾸면 데이터 갱신 뒤에도 남는다', async () => {
    await updateStretch('Arm_Circles', { sec: 45, when: 'post', name: '팔 크게 돌리기', hidden: true })
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    expect(await db.stretches.get('Arm_Circles')).toMatchObject({ sec: 45, when: 'post', name: '팔 크게 돌리기', hidden: true })
  })

  test('이전에 설치된 동작도 운동 전 루틴 정보(역할·종목·횟수)를 받는다', async () => {
    await db.stretches.update('Cat_Stretch', { kind: undefined, lifts: undefined, reps: undefined, sec: 40 })
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    expect(await db.stretches.get('Cat_Stretch')).toMatchObject({ kind: 'mobility', lifts: ['deadlift'], reps: '10회', sec: 40 })
  })

  test('직접 만든 스트레칭을 추가한다', async () => {
    const s = await addStretch({ name: '  문틀 가슴 스트레칭 ', part: 'chest', when: 'post' })
    expect(s).toMatchObject({ name: '문틀 가슴 스트레칭', custom: true, sec: 30 })
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    expect(await db.stretches.get(s.id)).toBeDefined()
  })
})

describe('신체 기록', () => {
  test('몸무게·골격근량·체지방률 항목이 기본으로 있다', async () => {
    expect((await listBodyMetrics()).map(m => [m.name, m.unit])).toEqual([['몸무게', 'kg'], ['골격근량', 'kg'], ['체지방률', '%']])
  })

  test('같은 날 같은 항목을 다시 적으면 값이 바뀌고 하나만 남는다', async () => {
    await setBodyEntry('weight', '2026-11-28', 72.4)
    await setBodyEntry('weight', '2026-11-28', 72.1)
    await setBodyEntry('weight', '2026-11-27', 72.6)
    const rows = (await allBodyEntries()).filter(e => e.metricId === 'weight')
    expect(rows.map(e => [e.date, e.value])).toEqual([['2026-11-27', 72.6], ['2026-11-28', 72.1]])
  })

  test('값을 비우면 그날 기록이 지워진다', async () => {
    await setBodyEntry('weight', '2026-11-28', 72.4)
    await setBodyEntry('weight', '2026-11-28', null)
    expect(await allBodyEntries()).toEqual([])
  })

  test('항목을 추가하고 숨길 수 있고, 데이터 갱신 뒤에도 남는다', async () => {
    const m = await addBodyMetric({ name: ' 허리둘레 ', unit: 'cm' })
    expect(m).toMatchObject({ name: '허리둘레', unit: 'cm', hidden: false })
    await updateBodyMetric('fat', { hidden: true })
    await db.kv.delete('seedSignature')
    await ensureSeeded()
    const all = await listBodyMetrics()
    expect(all.map(x => x.name)).toEqual(['몸무게', '골격근량', '체지방률', '허리둘레'])
    expect(all.find(x => x.id === 'fat')?.hidden).toBe(true)
  })
})

describe('백업과 복원', () => {
  async function makeData() {
    const s = await startSession(T0)
    await completeSets(await addItem(s.id, BENCH), 0, [[60, 10]])
    await finishSession(s.id, T0 + 60_000)
    await setBodyEntry('weight', '2026-11-28', 72.4)
    await updateSettings({ restDefaultSec: 120 })
    await updateExercise(BENCH, { name: '내 벤치', restSec: 150, favorite: true })
    await addExercise({ name: '머신 플라이', part: 'chest', mode: 'weight_reps' })
    await updateStretch('Arm_Circles', { sec: 45 })
  }

  test('내보낸 백업에 기록과 설정이 모두 들어 있다', async () => {
    await makeData()
    const file = await exportBackup(T0 + 1000)
    expect(file.data.sessions).toHaveLength(1)
    expect(file.data.bodyEntries).toHaveLength(1)
    expect(file.data.settings?.restDefaultSec).toBe(120)
    expect(file.data.exercises.length).toBeGreaterThan(700)
  })

  test('백업 시각은 파일을 만든 때가 아니라 저장을 마쳤다고 알린 때에 남는다', async () => {
    await exportBackup(T0 + 1000)
    expect(await lastBackupAt()).toBeNull()
    await markBackedUp(T0 + 2000)
    expect(await lastBackupAt()).toBe(T0 + 2000)
  })

  test('복원하면 그 백업을 만든 때가 마지막 백업 시각이 된다', async () => {
    await makeData()
    const file = JSON.parse(JSON.stringify(await exportBackup(T0 + 5000)))
    await importBackup(file)
    expect(await lastBackupAt()).toBe(T0 + 5000)
  })

  test('백업에 들어 있던 끝내지 않은 운동은 복원하지 않는다', async () => {
    await makeData()
    await addItem((await startSession(T0 + 90_000)).id, SQUAT)
    const file = JSON.parse(JSON.stringify(await exportBackup(T0)))
    expect(file.data.sessions).toHaveLength(2)
    await importBackup(file)
    expect(await getActiveSession()).toBeUndefined()
    expect(await db.sessions.count()).toBe(1)
  })

  test('지운 뒤 복원하면 기록·설정·직접 바꾼 것이 그대로 돌아온다', async () => {
    await makeData()
    const file = JSON.parse(JSON.stringify(await exportBackup(T0)))
    await db.delete()
    await db.open()
    await ensureSeeded()
    expect(await sessionsOn(dateKey(T0))).toHaveLength(0)

    await importBackup(file)
    expect(await sessionsOn(dateKey(T0))).toHaveLength(1)
    expect((await allBodyEntries()).map(e => e.value)).toEqual([72.4])
    expect((await getSettings()).restDefaultSec).toBe(120)
    expect(await db.exercises.get(BENCH)).toMatchObject({ name: '내 벤치', restSec: 150, favorite: true })
    expect((await listExercises('chest')).some(e => e.name === '머신 플라이' && e.custom)).toBe(true)
    expect((await db.stretches.get('Arm_Circles'))?.sec).toBe(45)
    expect(await db.exercises.count()).toBeGreaterThan(700)
  })

  test('복원은 지금 있던 기록을 백업의 것으로 바꾼다', async () => {
    await makeData()
    const file = JSON.parse(JSON.stringify(await exportBackup(T0)))
    const extra = await startSession(T0 + 86_400_000)
    await completeSets(await addItem(extra.id, SQUAT), 0, [[80, 5]])
    await finishSession(extra.id, T0 + 86_460_000)
    expect(await db.sessions.count()).toBe(2)
    await importBackup(file)
    expect(await db.sessions.count()).toBe(1)
  })

  test('복원 중 문제가 생기면 원래 기록이 그대로 남는다', async () => {
    await makeData()
    const file = JSON.parse(JSON.stringify(await exportBackup(T0)))
    file.data.sessions = [{ ...file.data.sessions[0] }, { ...file.data.sessions[0] }] // 같은 id 두 번 → 넣다가 실패
    await expect(importBackup(file)).rejects.toThrow()
    expect(await db.sessions.count()).toBe(1)
    expect((await getSettings()).restDefaultSec).toBe(120)
  })
})

describe('메인 종목', () => {
  async function finishedWithMain(at: number, exerciseId: string, main: boolean) {
    const s = await startSession(at)
    await addItem(s.id, exerciseId)
    await saveSession({ ...(await getActiveSession())!, items: [{ exerciseId, sets: [{ weight: 60, reps: 8, sec: null, km: null, done: true }], memo: '', ...(main ? { main: true, method: 'top_backoff' as const } : {}) }] })
    await finishSession(s.id, at + 1000)
  }

  test('처음 고른 종목이라도 메인이었던 적이 없으면 메인이 아니다 (웜업 종목이 메인으로 잡히지 않게)', async () => {
    const s = await startSession(T0)
    const one = await addItem(s.id, BENCH)
    expect(one.items[0].main).toBeFalsy()
  })

  test('지난 운동에서 메인이었던 종목을 고르면 메인이 되고 기본 운동법은 탑세트 + 백오프다', async () => {
    await finishedWithMain(T0 - 86_400_000 * 2, BENCH, true)
    const s = await startSession(T0)
    await addItem(s.id, SQUAT)
    const next = await addItem(s.id, BENCH)
    expect(next.items.map(i => Boolean(i.main))).toEqual([false, true])
    expect(next.items[1].method).toBe('top_backoff')
  })

  test('가장 최근에 메인을 해제했던 종목은 다시 메인이 되지 않는다', async () => {
    await finishedWithMain(T0 - 86_400_000 * 3, BENCH, true)
    await finishedWithMain(T0 - 86_400_000 * 2, BENCH, false)
    const s = await startSession(T0)
    expect((await addItem(s.id, BENCH)).items[0].main).toBeFalsy()
  })

  test('메인 해제는 메인 표시만 지운다', async () => {
    await finishedWithMain(T0 - 86_400_000 * 2, BENCH, true)
    const s = await startSession(T0)
    await addItem(s.id, BENCH)
    await setMainItem(s.id, null)
    expect((await getActiveSession())!.items.map(i => Boolean(i.main))).toEqual([false])
  })

  test('다른 종목을 메인으로 바꾸면 하나만 메인이다', async () => {
    const s = await startSession(T0)
    await addItem(s.id, BENCH)
    await addItem(s.id, SQUAT)
    await setMainItem(s.id, 1)
    const items = (await getActiveSession())!.items
    expect(items.map(i => Boolean(i.main))).toEqual([false, true])
    expect(items[1].method).toBe('top_backoff')
  })

  test('지난번에 그 종목에서 쓴 운동법이 다음에도 기본이 된다', async () => {
    await finishedWithMain(T0 - 86_400_000 * 2, BENCH, true)
    await updateExercise(BENCH, { method: 'five_by_five' })
    const s = await addItem((await startSession(T0)).id, BENCH)
    expect(s.items[0].method).toBe('five_by_five')
  })

  test('추천에 쓸 최근 기록을 최근 것부터 두 번까지 준다', async () => {
    for (const [i, w] of [50, 55, 60].entries()) {
      const s = await startSession(T0 + i * 86_400_000)
      await completeSets(await addItem(s.id, BENCH), 0, [[w, 8]])
      await finishSession(s.id, T0 + i * 86_400_000 + 1000)
    }
    expect((await recentItemsFor(BENCH, 2)).map(it => it.sets[0].weight)).toEqual([60, 55])
  })
})

describe('워밍업과 지난 기록', () => {
  async function finished(at: number, sets: { weight: number; reps: number; kind?: 'warmup' | 'top' }[]) {
    const s = await addItem((await startSession(at)).id, BENCH)
    s.items[0].sets = sets.map(x => ({ ...x, sec: null, km: null, done: true }))
    await saveSession(s)
    await finishSession(s.id, at + 1000)
  }

  test('종목 목록의 "지난번"과 다음에 깔리는 값은 워밍업이 아니라 본 세트다', async () => {
    await finished(T0, [{ weight: 50, reps: 8, kind: 'warmup' }, { weight: 100, reps: 6, kind: 'top' }])
    expect((await lastItemsMap()).get(BENCH)?.sets[0].weight).toBe(100)
    expect((await lastItemFor(BENCH))?.sets[0].weight).toBe(100)
  })

  test('추천에 쓰는 기록은 운동 한 번에 하나씩이다', async () => {
    const s = await startSession(T0)
    for (const w of [60, 65]) {
      const next = await addItem(s.id, BENCH)
      next.items[next.items.length - 1].sets = [{ weight: w, reps: 8, sec: null, km: null, done: true }]
      await saveSession(next)
    }
    await finishSession(s.id, T0 + 1000)
    expect(await recentItemsFor(BENCH, 6)).toHaveLength(1)
  })

  test('지난 날짜의 끝난 운동에 종목을 더해도 메인으로 삼지 않는다', async () => {
    const past = await createSessionOn('2026-11-20')
    expect((await addItem(past.id, BENCH)).items[0].main).toBeFalsy()
  })
})

test('식단 기록·내 음식·목표·즐겨찾기도 백업되고 복원된다', async () => {
  const m = await addMeal('2026-11-28', 640, '늦은 아침')
  await addMealItem(m.id, { foodId: 'R1', name: '닭', unit: 'g', amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } })
  await saveMyFood({ name: '내 도시락', unit: 'g', serving: 300, ingredients: null, kcal: 150, carb: 15, prot: 12, fat: 4, sugar: null, sodium: null })
  await saveDietTarget({ profile: null, manual: { kcal: 2100, prot: 140, carb: null, fat: null } })
  await toggleFavorite('R1')
  const file = JSON.parse(JSON.stringify(await exportBackup(T0)))
  expect(file.data.meals).toHaveLength(1)
  await db.delete()
  await db.open()
  await ensureSeeded()
  await importBackup(file)
  expect((await mealsOn('2026-11-28'))[0]).toMatchObject({ name: '늦은 아침', items: [{ amount: 150 }] })
  expect(await db.myFoods.count()).toBe(1)
  expect((await getDietTarget()).manual.kcal).toBe(2100)
  expect(((await db.kv.get('dietPrefs'))?.value as { favorites: string[] }).favorites).toEqual(['R1'])
})

test('식단이 없던 예전 백업으로 복원하면 식단 기록도 백업 때처럼 비워진다', async () => {
  const old = JSON.parse(JSON.stringify(await exportBackup(T0)))
  delete old.data.meals
  delete old.data.myFoods
  delete old.data.diet
  await addMeal('2026-11-28', 640)
  await importBackup(old)
  expect(await db.meals.count()).toBe(0)
})

test('종목을 위아래로 옮긴다. 끝에서는 그대로다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, BENCH)
  await addItem(s.id, SQUAT)
  await moveItem(s.id, 1, -1)
  expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([SQUAT, BENCH])
  await moveItem(s.id, 0, -1)
  await moveItem(s.id, 1, 1)
  expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([SQUAT, BENCH])
})

test('종목을 지운다', async () => {
  const s = await startSession(T0)
  await addItem(s.id, BENCH)
  await addItem(s.id, SQUAT)
  await removeItem(s.id, 0)
  expect((await getActiveSession())?.items.map(it => it.exerciseId)).toEqual([SQUAT])
})

describe('사진이 없는 종목', () => {
  test('직접 만든 머신 종목은 비슷한 종목의 사진과 근육 정보를 받는다', async () => {
    const ex = await addExercise({ name: '체스트 프레스 머신', part: 'chest', mode: 'weight_reps' })
    expect(ex.imageFrom).toBe('Machine_Bench_Press')
    expect(ex.images).toHaveLength(2)
    expect(ex.primaryMuscles).toEqual(['chest'])
  })

  test('전에 만들어 둔 종목도 앱을 열 때 사진을 받고, 비슷한 종목이 없으면 그대로 둔다', async () => {
    const base = { nameEn: null, mode: 'weight_reps' as const, restSec: null, featured: true, favorite: false, hidden: false, custom: true, lastUsedAt: null, primaryMuscles: [], secondaryMuscles: [], images: [], seedName: null }
    await db.exercises.bulkAdd([
      { ...base, id: 'custom-a', name: '레그 프레스 머신', part: 'leg' },
      { ...base, id: 'custom-b', name: '우리집 강아지 산책', part: 'leg' },
    ])
    await ensureSeeded()
    expect((await db.exercises.get('custom-a'))?.images.length).toBeGreaterThan(0)
    expect(await db.exercises.get('custom-b')).toMatchObject({ images: [] })
  })

  test('사진을 다른 종목 것으로 바꾸거나 뺄 수 있고, 뺀 것은 다시 채우지 않는다', async () => {
    const ex = await addExercise({ name: '체스트 프레스 머신', part: 'chest', mode: 'weight_reps' })
    await setExerciseImageFrom(ex.id, 'Pushups')
    expect(await db.exercises.get(ex.id)).toMatchObject({ imageFrom: 'Pushups', images: (await db.exercises.get('Pushups'))!.images })
    await setExerciseImageFrom(ex.id, null)
    await ensureSeeded()
    expect(await db.exercises.get(ex.id)).toMatchObject({ imageFrom: 'none', images: [], primaryMuscles: [] })
  })
})
