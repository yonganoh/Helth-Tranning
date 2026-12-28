import { BACKUP_APP, BACKUP_VERSION, backupFileName, daysSinceBackup, normalizeBackup, readBackup, type BackupFile } from './backup'

const file = (over: Partial<BackupFile> = {}): BackupFile => ({
  app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: 1_800_000_000_000,
  data: { exercises: [], sessions: [], stretches: [], bodyMetrics: [], bodyEntries: [], settings: null },
  ...over,
})

test('백업 파일 이름에 날짜가 들어간다', () => {
  expect(backupFileName(new Date(2026, 10, 28, 9, 5).getTime())).toBe('운동기록-백업-2026-11-28.json')
})

test('제대로 된 백업 글은 그대로 읽는다', () => {
  const result = readBackup(JSON.stringify(file()))
  expect(result).toEqual({ ok: true, file: file() })
})

test('JSON이 아니면 이유를 알려 준다', () => {
  expect(readBackup('안녕하세요')).toEqual({ ok: false, reason: '백업 파일이 아닙니다. 이 앱에서 내보낸 .json 파일을 골라 주세요.' })
})

test('다른 앱의 파일은 받지 않는다', () => {
  expect(readBackup(JSON.stringify({ app: 'other', version: 1, data: {} })).ok).toBe(false)
  expect(readBackup(JSON.stringify([1, 2, 3])).ok).toBe(false)
  expect(readBackup('null').ok).toBe(false)
})

test('이 앱보다 새 버전에서 만든 백업은 받지 않고 그렇다고 알려 준다', () => {
  expect(readBackup(JSON.stringify(file({ version: BACKUP_VERSION + 1 })))).toEqual({
    ok: false, reason: '이 백업은 더 새 버전의 앱에서 만든 것입니다. 앱을 새로 고친 뒤 다시 해 보세요.',
  })
})

test('목록이 빠졌거나 모양이 틀린 백업은 받지 않는다', () => {
  const broken = { ...file(), data: { ...file().data, sessions: 'x' } }
  expect(readBackup(JSON.stringify(broken)).ok).toBe(false)
  const badSession = { ...file(), data: { ...file().data, sessions: [{ id: 1 }] } }
  expect(readBackup(JSON.stringify(badSession)).ok).toBe(false)
})

test('마지막 백업 뒤 며칠 지났는지', () => {
  const now = new Date(2026, 10, 28, 9).getTime()
  expect(daysSinceBackup(null, now)).toBeNull()
  expect(daysSinceBackup(new Date(2026, 10, 28, 1).getTime(), now)).toBe(0)
  expect(daysSinceBackup(new Date(2026, 9, 20, 23).getTime(), now)).toBe(38)
})

describe('내용 검사', () => {
  const ex = { id: 'e1', name: '벤치', part: 'chest', mode: 'weight_reps' }
  const session = { id: 's1', date: '2026-11-28', startedAt: 1, endedAt: 2, items: [{ exerciseId: 'e1', sets: [{ weight: 60, reps: 10, done: true }] }] }
  const withData = (data: object) => JSON.stringify({ ...file(), data: { ...file().data, ...data } })
  const rejects = (data: object) => expect(readBackup(withData(data)).ok).toBe(false)

  test('제대로 된 줄은 받는다', () => {
    expect(readBackup(withData({ exercises: [ex], sessions: [session] })).ok).toBe(true)
  })

  test('이름·부위·기록 방식이 틀린 종목은 받지 않는다', () => {
    rejects({ exercises: [{ ...ex, name: 5 }] })
    rejects({ exercises: [{ ...ex, part: 'wing' }] })
    rejects({ exercises: [{ ...ex, mode: 'magic' }] })
  })

  test('세트 목록이 틀렸거나 끝난 시각이 숫자·null이 아닌 운동은 받지 않는다', () => {
    rejects({ sessions: [{ ...session, items: [{ exerciseId: 'e1', sets: 'x' }] }] })
    rejects({ sessions: [{ ...session, items: [null] }] })
    rejects({ sessions: [{ ...session, endedAt: undefined }] })
    rejects({ sessions: [{ ...session, endedAt: 'soon' }] })
    rejects({ sessions: [{ ...session, date: '28일' }] })
  })

  test('값이 숫자가 아닌 신체 기록, 구분이 틀린 스트레칭은 받지 않는다', () => {
    rejects({ bodyEntries: [{ id: 'a', metricId: 'weight', date: '2026-11-28', value: '72' }] })
    rejects({ stretches: [{ id: 'x', name: '팔', part: 'arm', when: 'sometimes' }] })
    rejects({ bodyMetrics: [{ id: 'm', name: null }] })
  })

  test('버전이 정수가 아니거나 백업 시각이 없으면 받지 않는다', () => {
    expect(readBackup(JSON.stringify(file({ version: 0.5 }))).ok).toBe(false)
    expect(readBackup(JSON.stringify({ ...file(), exportedAt: 'now' })).ok).toBe(false)
  })
})

describe('복원 전 다듬기', () => {
  test('이전 버전 백업에 없는 칸을 기본값으로 채운다', () => {
    const old = file()
    old.data.exercises = [{ id: 'custom-1', name: '내 운동', part: 'chest', mode: 'reps', custom: true } as never]
    old.data.stretches = [{ id: 'custom-2', name: '내 스트레칭', part: 'leg', when: 'post' } as never]
    old.data.sessions = [{ id: 's', date: '2026-11-28', startedAt: 1, endedAt: 2, items: [{ exerciseId: 'custom-1', sets: [{ reps: 8, done: true }] }] } as never]
    const out = normalizeBackup(old)
    expect(out.data.exercises[0]).toMatchObject({ primaryMuscles: [], images: [], favorite: false, hidden: false, restSec: null, lastUsedAt: null })
    expect(out.data.stretches[0]).toMatchObject({ sec: 30, images: [], pinned: false, hidden: false, custom: true })
    expect(out.data.sessions[0]).toMatchObject({ memo: '', stretchPre: [], stretchPost: [] })
    expect(out.data.sessions[0].items[0]).toMatchObject({ memo: '', sets: [{ weight: null, reps: 8, sec: null, km: null, done: true }] })
  })

  test('끝내지 않은 운동은 복원하지 않는다', () => {
    const f = file()
    f.data.sessions = [
      { id: 'a', date: '2026-11-27', startedAt: 1, endedAt: 2, items: [], memo: '', stretchPre: [], stretchPost: [] },
      { id: 'b', date: '2026-11-28', startedAt: 3, endedAt: null, items: [], memo: '', stretchPre: [], stretchPost: [] },
    ]
    expect(normalizeBackup(f).data.sessions.map(s => s.id)).toEqual(['a'])
  })
})

test('복원 전 다듬기는 세트 종류와 메인 종목·운동법을 그대로 둔다', () => {
  const f = file()
  f.data.sessions = [{
    id: 's', date: '2026-11-28', startedAt: 1, endedAt: 2, memo: '', stretchPre: [], stretchPost: [],
    items: [{ exerciseId: 'e', memo: '', main: true, method: 'top_backoff', sets: [
      { weight: 40, reps: 8, sec: null, km: null, done: true, kind: 'warmup', restSec: 60, restAuto: 'big' },
      { weight: 80, reps: 6, sec: null, km: null, done: true, kind: 'top', restSec: -5 },
      { weight: 70, reps: 9, sec: null, km: null, done: true, kind: 'nonsense' as never },
    ] }],
  }]
  const item = normalizeBackup(f).data.sessions[0].items[0]
  expect(item).toMatchObject({ main: true, method: 'top_backoff' })
  expect(item.sets.map(x => x.kind)).toEqual(['warmup', 'top', undefined])
  expect(item.sets.map(x => x.restSec)).toEqual([60, undefined, undefined])
  expect(item.sets[0].restAuto).toBe('big')
})

describe('식단이 들어간 백업', () => {
  const meal = { id: 'm1', date: '2026-11-28', at: 640, name: '', items: [{ foodId: 'R1', name: '닭', unit: 'g', amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } }] }
  const withDiet = (data: object) => JSON.stringify({ ...file(), data: { ...file().data, ...data } })

  test('식단 칸이 없는 예전 백업도 받고, 빈 식단으로 채운다', () => {
    const r = readBackup(JSON.stringify(file()))
    expect(r.ok && normalizeBackup(r.file).data).toMatchObject({ meals: [], myFoods: [], diet: null })
  })

  test('제대로 된 끼니는 받고, 모양이 틀린 끼니는 받지 않는다', () => {
    expect(readBackup(withDiet({ meals: [meal] })).ok).toBe(true)
    expect(readBackup(withDiet({ meals: [{ ...meal, at: 'noon' }] })).ok).toBe(false)
    expect(readBackup(withDiet({ meals: [{ ...meal, items: [{ ...meal.items[0], amount: '150' }] }] })).ok).toBe(false)
    expect(readBackup(withDiet({ meals: [{ ...meal, items: [{ ...meal.items[0], per100: { kcal: 'x' } }] }] })).ok).toBe(false)
    expect(readBackup(withDiet({ myFoods: [{ id: 'my-1', name: 3 }] })).ok).toBe(false)
  })
})

describe('식단 백업 다듬기', () => {
  const meal = { id: 'm1', date: '2026-11-28', at: 640, name: '', items: [{ foodId: 'R1', name: '닭', unit: 'g', amount: 150, per100: { kcal: 106, carb: 0, prot: 23, fat: 1.2, sugar: null, sodium: 50 } }] }
  const withDiet = (data: object) => JSON.stringify({ ...file(), data: { ...file().data, ...data } })

  test('터무니없는 양이나 칼로리는 받지 않는다', () => {
    expect(readBackup(withDiet({ meals: [{ ...meal, items: [{ ...meal.items[0], amount: -5 }] }] })).ok).toBe(false)
    expect(readBackup(withDiet({ meals: [{ ...meal, items: [{ ...meal.items[0], amount: 1e9 }] }] })).ok).toBe(false)
    expect(readBackup(withDiet({ meals: [{ ...meal, items: [{ ...meal.items[0], per100: { ...meal.items[0].per100, kcal: -1 } }] }] })).ok).toBe(false)
  })

  test('기준량을 잘못 적어 100g당 값이 아주 큰 내 음식이 있어도 백업 전체를 버리지 않는다', () => {
    const food = { id: 'my-1', name: '계란', unit: 'g', serving: 1, ingredients: null, kcal: 20000, carb: 100, prot: 1300, fat: 1400, sugar: null, sodium: null }
    expect(readBackup(withDiet({ myFoods: [food] })).ok).toBe(true)
  })

  test('목표·즐겨찾기 중 모양이 틀린 부분은 버리고 나머지는 받는다', () => {
    const r = readBackup(withDiet({ diet: {
      target: { profile: { sex: 'male', age: 35, height: 175, weight: null, activity: 9, goal: 'lose' }, manual: { kcal: 2100, prot: 'x', carb: null, fat: null } },
      prefs: { favorites: 'R1', lastAmount: { R1: 150, R2: 'x' }, mealSets: [{ id: 's1', name: '아침', items: meal.items }, { id: 's2', name: '깨짐', items: [{ amount: 1 }] }] },
    } }))
    expect(r.ok).toBe(true)
    const diet = r.ok ? normalizeBackup(r.file).data.diet : null
    expect(diet).toEqual({
      target: { profile: null, manual: { kcal: 2100, prot: null, carb: null, fat: null } },
      prefs: { favorites: [], lastAmount: { R1: 150 }, mealSets: [{ id: 's1', name: '아침', items: meal.items }] },
    })
  })
})

describe('운동 계획이 들어간 백업', () => {
  const plan = { date: '2026-12-03', items: [{ exerciseId: 'e', memo: '', main: true, method: 'top_backoff', sets: [
    { weight: 80, reps: 6, sec: null, km: null, done: true, kind: 'top', auto: true },
  ] }] }
  test('계획을 받고, 세트는 미완료로 다듬는다', () => {
    const r = readBackup(JSON.stringify(file({ data: { ...file().data, plans: [plan] } as never })))
    expect(r.ok).toBe(true)
    const out = normalizeBackup((r as { file: BackupFile }).file).data.plans!
    expect(out[0].items[0]).toMatchObject({ main: true, method: 'top_backoff' })
    expect(out[0].items[0].sets[0]).toEqual({ weight: 80, reps: 6, sec: null, km: null, done: false, kind: 'top' })
  })
  test('계획이 없는 예전 백업은 빈 목록, 모양이 틀린 계획은 받지 않는다', () => {
    expect(normalizeBackup(file()).data.plans).toEqual([])
    expect(readBackup(JSON.stringify(file({ data: { ...file().data, plans: [{ date: 'x', items: [] }] } as never }))).ok).toBe(false)
  })
})

test('루틴 id가 겹친 백업은 하나만 남긴다', () => {
  const r = { id: 'r1', part: 'chest', name: '가슴', exerciseIds: ['e'] }
  const out = normalizeBackup(file({ data: { ...file().data, routines: [r, { ...r, name: '둘째' }] } as never })).data.routines!
  expect(out.map(x => x.name)).toEqual(['가슴'])
})

test('아침 컨디션: 모양이 틀린 칸·줄은 버리고 날짜순으로 받는다', () => {
  const withDiet = (data: object) => JSON.stringify({ ...file(), data: { ...file().data, ...data } })
  const r = readBackup(withDiet({ conditions: [
    { date: '2026-12-12', sleep: 82, battery: 150, readiness: 70, hrv: 'balanced', feel: 4 },
    { date: '2026-12-11', sleep: 'x', battery: 40, readiness: null, hrv: 'great', feel: 9 },
    { date: 'nope', sleep: 80 },
    { date: '2026-12-12', sleep: 10 },
  ] }))
  expect(r.ok).toBe(true)
  expect(r.ok ? normalizeBackup(r.file).data.conditions : null).toEqual([
    { date: '2026-12-11', sleep: null, battery: 40, readiness: null, hrv: null, feel: null },
    { date: '2026-12-12', sleep: 82, battery: null, readiness: 70, hrv: 'balanced', feel: 4 },
  ])
})
