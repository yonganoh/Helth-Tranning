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
