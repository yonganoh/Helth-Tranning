import { db } from './db'
import { exportBackup, importBackup } from './backup'
import { addItem, addPlanItem, addRoutine, overwriteRoutine, updateExercise, addRoutineToPlan, addRoutineToSession, deleteRoutine, moveRoutineExercise, ensureSeeded, getPlan, getSession, nextRoutineName, renameRoutine, routinesFor, startSession, finishSession, updateSession } from './repo'
import { routineMemosOf, routineSetsOf } from '@/domain/session'
import { supersetGroupsOf } from '@/domain/superset'

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
const FLY = 'Dumbbell_Flyes'
const SQUAT = 'Barbell_Squat'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await ensureSeeded()
})

test('부위마다 루틴을 여러 개 만들고, 이름 순으로 그 부위 것만 보인다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 B', exerciseIds: [BENCH] })
  await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [FLY, BENCH] })
  await addRoutine({ part: 'leg', name: '하체', exerciseIds: [SQUAT] })
  const chest = await routinesFor('chest')
  expect(chest.map(r => r.name)).toEqual(['가슴 A', '가슴 B'])
  expect(chest[0].exerciseIds).toEqual([FLY, BENCH])
})

test('같은 종목이 두 번 들어가면 한 번만 남기고, 빈 루틴이나 빈 이름은 만들지 않는다', async () => {
  const r = await addRoutine({ part: 'chest', name: '  가슴  ', exerciseIds: [BENCH, BENCH, FLY] })
  expect(r.name).toBe('가슴')
  expect(r.exerciseIds).toEqual([BENCH, FLY])
  await expect(addRoutine({ part: 'chest', name: '가슴', exerciseIds: [] })).rejects.toThrow()
  await expect(addRoutine({ part: 'chest', name: ' ', exerciseIds: [BENCH] })).rejects.toThrow()
})

test('기본 이름은 "가슴 루틴 n"으로, 이미 있는 번호 다음이다', async () => {
  expect(await nextRoutineName('chest', '가슴')).toBe('가슴 루틴 1')
  await addRoutine({ part: 'chest', name: '가슴 루틴 1', exerciseIds: [BENCH] })
  await addRoutine({ part: 'chest', name: '가슴 루틴 3', exerciseIds: [BENCH] })
  expect(await nextRoutineName('chest', '가슴')).toBe('가슴 루틴 4')
})

test('이름을 바꾸고 지울 수 있다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH] })
  await renameRoutine(r.id, '가슴 강하게')
  expect((await routinesFor('chest'))[0].name).toBe('가슴 강하게')
  await deleteRoutine(r.id)
  expect(await routinesFor('chest')).toEqual([])
})

test('루틴을 오늘 운동에 불러오면 순서대로 들어가고, 이미 있는 종목과 지워진 종목은 건너뛴다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH, 'gone', FLY] })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, { ...r, exerciseIds: [BENCH, 'gone', FLY] })
  await addRoutineToSession(s.id, r)
  expect((await getSession(s.id))?.items.map(it => it.exerciseId)).toEqual([BENCH, FLY])
})

test('루틴을 계획에 불러온다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [FLY, BENCH] })
  await addRoutineToPlan('2026-12-05', r)
  expect((await getPlan('2026-12-05'))?.items.map(it => it.exerciseId)).toEqual([FLY, BENCH])
})

test('루틴은 백업에 들어가고 복원된다', async () => {
  await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH] })
  const file = await exportBackup(1)
  expect(file.data.routines).toHaveLength(1)
  await db.routines.clear()
  await importBackup(file)
  expect((await routinesFor('chest')).map(r => r.name)).toEqual(['가슴'])
})

test('숨긴 종목은 루틴에서 불러오지 않는다', async () => {
  await updateExercise(FLY, { hidden: true })
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [FLY, BENCH] })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, r)
  expect((await getSession(s.id))?.items.map(it => it.exerciseId)).toEqual([BENCH])
})

test('루틴을 지금 종목으로 덮어쓴다. 이름과 부위는 그대로다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴 A', exerciseIds: [BENCH] })
  await overwriteRoutine(r.id, [FLY, BENCH, FLY])
  const [after] = await routinesFor('chest')
  expect(after).toEqual({ ...r, exerciseIds: [FLY, BENCH] })
  await expect(overwriteRoutine(r.id, [])).rejects.toThrow()
})

const set = (weight: number, reps: number, extra: object = {}) => ({ weight, reps, sec: null, km: null, done: true, ...extra })

test('루틴에 세트(무게·횟수)를 저장하고, 불러오면 그대로 미완료로 들어간다', async () => {
  const items = [
    { exerciseId: BENCH, memo: '', sets: [set(60, 10, { kind: 'warmup' }), set(80, 6, { target: 8, failed: true }), set(80, 8, { auto: true })] },
    { exerciseId: FLY, memo: '', sets: [set(14, 12)] },
  ]
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH, FLY], sets: routineSetsOf(items) })
  const [saved] = await routinesFor('chest')
  expect(saved.sets?.[BENCH]).toEqual([
    { weight: 60, reps: 10, sec: null, km: null, done: false, kind: 'warmup' },
    { weight: 80, reps: 8, sec: null, km: null, done: false },
    { weight: 80, reps: 8, sec: null, km: null, done: false },
  ])
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, saved)
  const loaded = (await getSession(s.id))!.items
  expect(loaded[0].sets.map(x => [x.weight, x.reps, x.done])).toEqual([[60, 10, false], [80, 8, false], [80, 8, false]])
  expect(loaded[1].sets.map(x => [x.weight, x.reps])).toEqual([[14, 12]])

  await addRoutineToPlan('2026-12-10', r)
  expect((await getPlan('2026-12-10'))!.items[1].sets.map(x => [x.weight, x.reps])).toEqual([[14, 12]])
})

test('덮어쓰기는 세트도 바꾸고, 세트를 저장한 루틴도 백업·복원된다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH] })
  await overwriteRoutine(r.id, [BENCH], { [BENCH]: [set(90, 5)] })
  expect((await routinesFor('chest'))[0].sets?.[BENCH].map(x => [x.weight, x.reps, x.done])).toEqual([[90, 5, false]])
  const file = await exportBackup(1)
  await db.routines.clear()
  await importBackup(file)
  expect((await routinesFor('chest'))[0].sets?.[BENCH].map(x => [x.weight, x.reps])).toEqual([[90, 5]])
})

test('루틴에 종목 메모도 저장되고, 불러오면 메모가 따라온다. 덮어쓰기·백업도 메모를 지킨다', async () => {
  const items = [
    { exerciseId: BENCH, memo: ' 그립 넓게 ', sets: [set(80, 8)] },
    { exerciseId: FLY, memo: '', sets: [set(14, 12)] },
  ]
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH, FLY], sets: routineSetsOf(items), memos: routineMemosOf(items) })
  expect(r.memos).toEqual({ [BENCH]: '그립 넓게' })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, r)
  expect((await getSession(s.id))!.items.map(it => it.memo)).toEqual(['그립 넓게', ''])
  await addRoutineToPlan('2026-12-11', r)
  expect((await getPlan('2026-12-11'))!.items[0].memo).toBe('그립 넓게')

  await overwriteRoutine(r.id, [FLY], undefined, { [FLY]: '천천히 내리기' })
  const file = await exportBackup(1)
  await db.routines.clear()
  await importBackup(file)
  expect((await routinesFor('chest'))[0].memos).toEqual({ [FLY]: '천천히 내리기' })
})

test('슈퍼세트 묶음도 루틴에 저장되고, 불러오면 다시 묶인다', async () => {
  const items = [
    { exerciseId: BENCH, memo: '', sets: [set(80, 8)], superset: 'g' },
    { exerciseId: FLY, memo: '', sets: [set(14, 12)], superset: 'g' },
    { exerciseId: SQUAT, memo: '', sets: [set(100, 5)] },
  ]
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH, FLY, SQUAT], supersets: supersetGroupsOf(items) })
  expect(r.supersets).toEqual([[BENCH, FLY]])
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, r)
  const loaded = (await getSession(s.id))!.items
  expect(loaded[0].superset).toBeDefined()
  expect(loaded[0].superset).toBe(loaded[1].superset)
  expect(loaded[2].superset).toBeUndefined()
  await addRoutineToPlan('2026-12-12', r)
  const plan = (await getPlan('2026-12-12'))!.items
  expect(plan[0].superset).toBe(plan[1].superset)

  const file = await exportBackup(1)
  await db.routines.clear()
  await importBackup(file)
  expect((await routinesFor('chest'))[0].supersets).toEqual([[BENCH, FLY]])
})

test('루틴 안에서 종목 순서를 옮기고, 떨어진 슈퍼세트 묶음은 푼다', async () => {
  const r = await addRoutine({ part: 'chest', name: '순서', exerciseIds: [BENCH, FLY, 'Dips_-_Chest_Version'], supersets: [[BENCH, FLY]] })
  await moveRoutineExercise(r.id, 2, 0)
  let saved = (await routinesFor('chest')).find(x => x.id === r.id)!
  expect(saved.exerciseIds).toEqual(['Dips_-_Chest_Version', BENCH, FLY])
  expect(saved.supersets).toEqual([[BENCH, FLY]])
  await moveRoutineExercise(r.id, 1, 2)
  saved = (await routinesFor('chest')).find(x => x.id === r.id)!
  expect(saved.exerciseIds).toEqual(['Dips_-_Chest_Version', FLY, BENCH])
  expect(saved.supersets).toEqual([[FLY, BENCH]])
  await moveRoutineExercise(r.id, 0, 1)
  saved = (await routinesFor('chest')).find(x => x.id === r.id)!
  expect(saved.exerciseIds).toEqual([FLY, 'Dips_-_Chest_Version', BENCH])
  expect(saved.supersets).toBeUndefined()
})

test('루틴으로 시작한 운동을 저장하면 그 루틴의 무게·횟수가 이번 기록으로 바뀐다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH, FLY], sets: { [BENCH]: [set(60, 10), set(60, 10)], [FLY]: [set(14, 12)] } })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, (await routinesFor('chest'))[0])
  await updateSession(s.id, x => ({
    ...x,
    items: x.items.map(it => (it.exerciseId === BENCH
      ? { ...it, sets: [set(62.5, 10), set(65, 8, { target: 10, failed: true }), { ...set(65, 8), done: false }] }
      : { ...it, sets: it.sets.map(y => ({ ...y, done: false })) })),
  }))
  expect(await finishSession(s.id, Date.now())).toBe('saved')
  const [after] = await routinesFor('chest')
  expect(after.id).toBe(r.id)
  // 한 종목: 한 만큼(완료한 세트)으로, 못 채운 세트는 계획했던 횟수로
  expect(after.sets?.[BENCH].map(x => [x.weight, x.reps, x.done])).toEqual([[62.5, 10, false], [65, 10, false]])
  // 안 한 종목은 그대로
  expect(after.sets?.[FLY].map(x => [x.weight, x.reps])).toEqual([[14, 12]])
  expect(after.exerciseIds).toEqual([BENCH, FLY])
})

test('이미 끝난 운동을 고쳐서 저장하거나, 루틴 없이 한 운동은 루틴을 바꾸지 않는다', async () => {
  await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH], sets: { [BENCH]: [set(60, 10)] } })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, (await routinesFor('chest'))[0])
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: [set(70, 5)] })) }))
  await finishSession(s.id, Date.now())
  expect((await routinesFor('chest'))[0].sets?.[BENCH][0].weight).toBe(70)
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: [set(99, 1)] })) }))
  await finishSession(s.id, Date.now())
  expect((await routinesFor('chest'))[0].sets?.[BENCH][0].weight).toBe(70)
  const t = await startSession(Date.now() + 1000)
  await updateSession(t.id, x => ({ ...x, items: [{ exerciseId: BENCH, memo: '', sets: [set(100, 1)] }] }))
  await finishSession(t.id, Date.now())
  expect((await routinesFor('chest'))[0].sets?.[BENCH][0].weight).toBe(70)
})

test('루틴을 지운 뒤 운동을 저장해도 오류 없이 저장된다', async () => {
  const r = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [BENCH] })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, r)
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: [set(70, 5)] })) }))
  await deleteRoutine(r.id)
  expect(await finishSession(s.id, Date.now())).toBe('saved')
})

test('같은 종목이 든 다른 루틴은 따라오지 않는다: 가슴 루틴의 푸쉬업 10개·15초가 등 루틴 푸쉬업 8개·10초를 바꾸지 않는다', async () => {
  const PU = 'Pushups'
  const chest = await addRoutine({ part: 'chest', name: '가슴', exerciseIds: [PU], sets: { [PU]: [set(0, 8, { restSec: 10 })] } })
  const back = await addRoutine({ part: 'back', name: '등', exerciseIds: [PU], sets: { [PU]: [set(0, 8, { restSec: 10 })] } })
  const s = await startSession(Date.now())
  await addRoutineToSession(s.id, chest)
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: [set(0, 10, { restSec: 15 })] })) }))
  await finishSession(s.id, Date.now())
  expect((await routinesFor('chest'))[0].sets?.[PU].map(x => [x.reps, x.restSec])).toEqual([[10, 15]])
  expect((await routinesFor('back'))[0].sets?.[PU].map(x => [x.reps, x.restSec])).toEqual([[8, 10]])
  // 두 루틴을 같이 불러도 종목은 먼저 불러온 루틴 것이다
  const t = await startSession(Date.now() + 1000)
  await addRoutineToSession(t.id, back)
  await addRoutineToSession(t.id, chest)
  await updateSession(t.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: [set(0, 6, { restSec: 20 })] })) }))
  await finishSession(t.id, Date.now())
  expect((await routinesFor('back'))[0].sets?.[PU].map(x => [x.reps, x.restSec])).toEqual([[6, 20]])
  expect((await routinesFor('chest'))[0].sets?.[PU].map(x => [x.reps, x.restSec])).toEqual([[10, 15]])
})

test('운동을 저장하면 고치거나 지운 메모도 그 루틴에만 저장된다', async () => {
  const sets = { [BENCH]: [{ weight: 60, reps: 8, sec: null, km: null, done: false }], [FLY]: [{ weight: 10, reps: 12, sec: null, km: null, done: false }] }
  const a = await addRoutine({ part: 'chest', name: 'A', exerciseIds: [BENCH, FLY], sets, memos: { [BENCH]: '옛 메모', [FLY]: '지울 메모' } })
  const b = await addRoutine({ part: 'chest', name: 'B', exerciseIds: [BENCH], sets, memos: { [BENCH]: 'B 메모' } })
  const s = await startSession(1000)
  await addRoutineToSession(s.id, a)
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, memo: it.exerciseId === BENCH ? '새 메모' : '', sets: it.sets.map(e => ({ ...e, done: true })) })) }))
  await finishSession(s.id, 2000)
  expect((await db.routines.get(a.id))?.memos).toEqual({ [BENCH]: '새 메모' })
  expect((await db.routines.get(b.id))?.memos).toEqual({ [BENCH]: 'B 메모' })
})

test('하나씩 더한 종목은 지난번 메모가 따라오고, 지웠으면 따라오지 않는다. 루틴은 루틴의 메모만 쓴다', async () => {
  const run = async (at: number, memo?: string) => {
    const s = await startSession(at)
    const added = (await addItem(s.id, BENCH)).items[0].memo
    await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, memo: memo ?? it.memo, sets: it.sets.map(e => ({ ...e, done: true })) })) }))
    await finishSession(s.id, at + 1)
    return added
  }
  expect(await run(1000, '그립 좁게')).toBe('')
  expect(await run(2000)).toBe('그립 좁게')
  expect((await addPlanItem('2030-01-01', BENCH)).items[0].memo).toBe('그립 좁게')
  const r = await addRoutine({ part: 'chest', name: 'A', exerciseIds: [BENCH] })
  const s = await startSession(3000)
  expect((await addRoutineToSession(s.id, r))!.items[0].memo).toBe('')
  await db.sessions.delete(s.id)
  expect(await run(4000, '')).toBe('그립 좁게')
  expect(await run(5000)).toBe('')
})
