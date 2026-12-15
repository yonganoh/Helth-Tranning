import { db } from './db'
import { addItem, addPlanItem, copySessionToPlan, deletePlan, ensureSeeded, finishSession, getPlan, lastItemFor, plansBetween, saveSession, sessionsBetween, startSession, updatePlan } from './repo'

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
const SQUAT = 'Barbell_Squat'
const T0 = new Date(2026, 10, 28, 10, 0).getTime()

beforeEach(async () => {
  await db.delete()
  await db.open()
  await ensureSeeded()
})

async function finishedBench() {
  const s = await startSession(T0)
  const withItem = await addItem(s.id, BENCH)
  // 사용자가 메인으로 지정한 지난 운동
  Object.assign(withItem.items[0], { main: true, method: 'top_backoff' })
  withItem.items[0].sets = [
    { weight: 40, reps: 10, sec: null, km: null, done: true, kind: 'warmup' },
    { weight: 80, reps: 6, sec: null, km: null, done: true, kind: 'top' },
    { weight: 70, reps: 8, sec: null, km: null, done: true, kind: 'backoff', auto: true },
    { weight: 70, reps: 8, sec: null, km: null, done: false },
  ]
  await saveSession(withItem)
  await finishSession(s.id, T0 + 3600_000)
  return s.id
}

test('계획에 종목을 더하면 지난번 값이 깔리고 지난번 메인이던 종목이 메인이 된다', async () => {
  await finishedBench()
  const plan = await addPlanItem('2026-11-30', BENCH)
  expect(plan.items[0]).toMatchObject({ exerciseId: BENCH, main: true, method: 'top_backoff' })
  expect(plan.items[0].sets.map(s => [s.weight, s.reps, s.done])).toEqual([[80, 6, false], [70, 8, false]])
  await addPlanItem('2026-11-30', SQUAT)
  expect((await getPlan('2026-11-30'))!.items.map(i => Boolean(i.main))).toEqual([true, false])
})

test('계획에서 마지막 종목을 빼면 계획이 사라진다', async () => {
  await addPlanItem('2026-11-30', BENCH)
  await updatePlan('2026-11-30', p => ({ ...p, items: [] }))
  expect(await getPlan('2026-11-30')).toBeUndefined()
})

test('지난 운동을 계획으로 복사한다: 완료한 세트만, 미완료로, 종류는 그대로', async () => {
  const id = await finishedBench()
  await copySessionToPlan(id, '2026-11-30', 'replace')
  const plan = (await getPlan('2026-11-30'))!
  expect(plan.items[0].sets.map(s => [s.kind ?? 'normal', s.weight, s.done, s.auto])).toEqual([
    ['warmup', 40, false, undefined], ['top', 80, false, undefined], ['backoff', 70, false, undefined],
  ])
  expect(plan.items[0]).toMatchObject({ main: true, method: 'top_backoff' })
  await copySessionToPlan(id, '2026-11-30', 'append')
  expect((await getPlan('2026-11-30'))!.items).toHaveLength(2)
  await copySessionToPlan(id, '2026-11-30', 'replace')
  expect((await getPlan('2026-11-30'))!.items).toHaveLength(1)
})

test('계획은 기록이 아니다: 지난번 값과 운동 목록에 들어가지 않는다', async () => {
  await addPlanItem('2026-11-30', BENCH)
  await updatePlan('2026-11-30', p => ({ ...p, items: p.items.map(it => ({ ...it, sets: it.sets.map(s => ({ ...s, weight: 999 })) })) }))
  expect(await lastItemFor(BENCH)).toBeUndefined()
  expect(await sessionsBetween('2026-11-01', '2026-12-31')).toEqual([])
})

test('기간 안의 계획을 날짜 순으로 주고, 지울 수 있다', async () => {
  await addPlanItem('2026-12-02', SQUAT)
  await addPlanItem('2026-11-30', BENCH)
  expect((await plansBetween('2026-11-01', '2026-12-31')).map(p => p.date)).toEqual(['2026-11-30', '2026-12-02'])
  await deletePlan('2026-11-30')
  expect((await plansBetween('2026-11-01', '2026-12-31')).map(p => p.date)).toEqual(['2026-12-02'])
})

test('계획으로 복사할 때 그날의 RIR과 증량 안내는 가져가지 않는다', async () => {
  const id = await finishedBench()
  const s = (await db.sessions.get(id))!
  await db.sessions.put({ ...s, items: s.items.map(it => ({ ...it, progressed: { from: 77.5, to: 80 }, sets: it.sets.map(x => ({ ...x, rir: 1 })) })) })
  await copySessionToPlan(id, '2026-11-30', 'replace')
  const item = (await getPlan('2026-11-30'))!.items[0]
  expect(item.progressed).toBeUndefined()
  expect(item.sets.every(x => x.rir === undefined)).toBe(true)
})
