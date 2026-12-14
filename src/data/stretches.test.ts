import list from './stretches.json'

const PARTS = ['chest', 'back', 'shoulder', 'arm', 'core', 'leg']

test('스트레칭 136개가 6개 부위로 나뉘어 있다', () => {
  expect(list).toHaveLength(136)
  expect(list.every(s => PARTS.includes(s.part))).toBe(true)
  expect(new Set(list.map(s => s.id)).size).toBe(136)
})

test('목 스트레칭은 어깨 부위에 들어간다', () => {
  expect(list.find(s => s.id === 'Side_Neck_Stretch')?.part).toBe('shoulder')
})

test('모두 한글 이름이 있고 기본 30초다', () => {
  expect(list.every(s => /[가-힣]/.test(s.name))).toBe(true)
  expect(list.every(s => s.sec === 30)).toBe(true)
})

test('움직이는 동작과 폼롤러는 운동 전, 나머지는 운동 후다', () => {
  const when = (id: string) => list.find(s => s.id === id)?.when
  expect(when('Arm_Circles')).toBe('pre')
  expect(when('Hamstring-SMR')).toBe('pre')
  expect(when('Seated_Hamstring')).toBe('post')
  expect(when('Childs_Pose')).toBe('post')
})

test('부위마다 운동 후 스트레칭이 3개 이상 있다', () => {
  for (const p of PARTS) expect(list.filter(s => s.part === p && s.when === 'post').length, p).toBeGreaterThanOrEqual(3)
})

test('이름 예시', () => {
  const name = (id: string) => list.find(s => s.id === id)?.name
  expect(name('Arm_Circles')).toBe('팔 돌리기')
  expect(name('Hamstring-SMR')).toBe('햄스트링 폼롤러')
  expect(name('Childs_Pose')).toBe('차일드 포즈')
})

test('흔한 동작이 앞 순서를 받고, 부위 이름만 남는 운동 후 동작에는 스트레칭이 붙는다', () => {
  const get = (id: string) => list.find(s => s.id === id)!
  expect(get('Quad_Stretch').order).toBeLessThan(get('One_Half_Locust').order)
  expect(get('Adductor_Groin').name).toBe('내전근 사타구니 스트레칭')
  expect(get('Childs_Pose').name).toBe('차일드 포즈')
})

test('무릎 관리 동작 6개가 항상 보여 주기로 켜져 있다', () => {
  const pinned = list.filter(s => s.pinned)
  expect(pinned.map(s => s.id).sort()).toEqual([
    'IT_Band_and_Glute_Stretch', 'Iliotibial_Tract-SMR', 'Kneeling_Hip_Flexor', 'Quad_Stretch', 'Quadriceps-SMR',
    'Standing_Hamstring_and_Calf_Stretch',
  ])
  expect(pinned.filter(s => s.when === 'pre')).toHaveLength(2)
})

test('주요 4종목마다 운동 전 폼롤러·가동성·활성화 동작이 있고, 가동성·활성화는 횟수로 한다', () => {
  for (const lift of ['squat', 'deadlift', 'bench', 'ohp']) {
    const of = (kind: string) => list.filter(s => s.when === 'pre' && s.kind === kind && s.lifts?.includes(lift))
    expect(of('roll').length, lift).toBeGreaterThanOrEqual(1)
    expect(of('mobility').length, lift).toBeGreaterThanOrEqual(3)
    expect(of('activation').length, lift).toBeGreaterThanOrEqual(1)
  }
  expect(list.filter(s => s.kind === 'mobility' || s.kind === 'activation').every(s => s.reps)).toBe(true)
  expect(list.filter(s => s.images.length === 0).every(s => s.cue)).toBe(true)
})
