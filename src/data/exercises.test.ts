import list from './exercises.json'

const PARTS = ['chest', 'back', 'shoulder', 'arm', 'core', 'leg']

test('스트레칭과 유산소 분류는 1단계 목록에 없다', () => {
  expect(list.length).toBeGreaterThan(500)
  expect(list.every(e => e.part !== 'cardio')).toBe(true)
})

test('모든 종목은 6개 부위 중 하나다', () => {
  expect(list.every(e => PARTS.includes(e.part))).toBe(true)
})

test('부위마다 자주 쓰는 종목이 8개 이상이고 한글 이름이다', () => {
  for (const p of PARTS) {
    const f = list.filter(e => e.part === p && e.featured)
    expect(f.length, p).toBeGreaterThanOrEqual(8)
    expect(f.every(e => /[가-힣]/.test(e.name)), p).toBe(true)
  }
})

test('맨몸 종목은 횟수만 기록한다', () => {
  expect(list.find(e => e.id === 'Pullups')?.mode).toBe('reps')
  expect(list.find(e => e.id === 'Barbell_Squat')?.mode).toBe('weight_reps')
})

test('버티는 종목은 시간으로 기록한다', () => {
  expect(list.find(e => e.id === 'Plank')?.mode).toBe('time')
})

test('id는 중복이 없다', () => {
  expect(new Set(list.map(e => e.id)).size).toBe(list.length)
})

test('영어 이름이 남아 있어 검색에 쓸 수 있다', () => {
  expect(list.find(e => e.id === 'Barbell_Bench_Press_-_Medium_Grip')?.nameEn).toBe('Barbell Bench Press - Medium Grip')
})

test('거의 모든 종목에 한글 이름이 있고 영어 이름이 그대로 섞인 종목은 드물다', () => {
  const korean = list.filter(e => /[가-힣]/.test(e.name))
  expect(korean.length / list.length).toBeGreaterThan(0.99)
  const pure = list.filter(e => !/[A-Za-z]{3,}/.test(e.name))
  expect(pure.length / list.length).toBeGreaterThan(0.85)
})

test('사전으로 옮긴 이름 예시', () => {
  const name = (id: string) => list.find(e => e.id === id)?.name
  expect(name('Incline_Dumbbell_Flyes')).toBe('인클라인 덤벨 플라이')
  expect(name('One-Arm_Kettlebell_Row')).toBe('원암 케틀벨 로우')
  expect(name('Barbell_Bench_Press_-_Medium_Grip')).toBe('벤치프레스')
})

test('종목마다 쓰는 근육과 자세 사진 경로가 있다', () => {
  const bench = list.find(e => e.id === 'Barbell_Bench_Press_-_Medium_Grip')!
  expect(bench.primaryMuscles).toEqual(['chest'])
  expect(bench.secondaryMuscles).toEqual(expect.arrayContaining(['shoulders', 'triceps']))
  expect(bench.images).toEqual(['Barbell_Bench_Press_-_Medium_Grip/0.jpg', 'Barbell_Bench_Press_-_Medium_Grip/1.jpg'])
  expect(list.every(e => e.primaryMuscles.length > 0 && Array.isArray(e.images))).toBe(true)
})
