import { decodeFoods, defaultAmount, displayName, eatenItems, foodTags, mealTotals, plannedItems, nutritionFor, portionsOf, searchFoods, sortFoods, type Food } from './food'

const raw = [
  ['D101-1', '김치찌개_돼지고기', '', 60, 3, 4.5, 3.2, 1, 400, 0, null, 600],
  ['R201-1', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null],
  ['R201-2', '닭고기_가슴살_구운것', '', 160, 0, 31, 3.5, null, 70, 0, null, null],
  ['P301-1', '닭가슴살 스테이크 오리지널', '하림', 140, 5, 22, 3, 1, 380, 0, 100, 100],
  ['P401-1', '바나나우유', '빙그레', 66, 11, 2.5, 1.4, 10, 50, 1, 240, 240],
] as const

const foods = decodeFoods({ version: 'v', source: 's', foods: raw as never })
const byId = (id: string) => foods.find(f => f.id === id)!

test('압축된 음식 목록을 풀고, 출처를 코드로 가린다', () => {
  expect(byId('P401-1')).toMatchObject({
    name: '바나나우유', maker: '빙그레', unit: 'ml', kcal: 66, carb: 11, prot: 2.5, fat: 1.4, sugar: 10, sodium: 50,
    serving: 240, pack: 240, kind: 'processed',
  })
  expect(byId('D101-1').kind).toBe('dish')
  expect(byId('R201-1').kind).toBe('raw')
})

test('화면에 보이는 이름은 밑줄을 띄어 쓴다', () => {
  expect(displayName(byId('R201-1'))).toBe('닭고기 가슴살 생것')
})

describe('검색', () => {
  const names = (list: Food[]) => list.map(f => f.id)

  test('띄어 쓴 낱말이 모두 들어간 음식만, 밑줄도 띄어쓰기로 보고 찾는다', () => {
    expect(names(searchFoods(foods, [], '가슴살 구운'))).toEqual(['R201-2'])
  })

  test('업체 이름으로도 찾는다', () => {
    expect(names(searchFoods(foods, [], '하림'))).toEqual(['P301-1'])
  })

  test('검색어로 시작하는 이름, 짧은 이름이 먼저다', () => {
    expect(names(searchFoods(foods, [], '닭'))).toEqual(['R201-1', 'R201-2', 'P301-1'])
  })

  test('내 음식이 맨 위에 온다', () => {
    const mine = { ...byId('R201-1'), id: 'my-1', name: '내 닭가슴살 도시락', kind: 'mine' as const }
    expect(names(searchFoods(foods, [mine], '닭가슴살'))[0]).toBe('my-1')
  })

  test('빈 검색어는 아무것도 주지 않고, 많으면 개수를 자른다', () => {
    expect(searchFoods(foods, [], '   ')).toEqual([])
    expect(searchFoods(foods, [], '닭', 2)).toHaveLength(2)
  })
})

describe('양과 영양', () => {
  test('100g 기준 값을 먹은 양만큼 계산한다', () => {
    expect(nutritionFor(byId('R201-1'), 150)).toEqual({ kcal: 159, carb: 0, prot: 34.5, fat: 1.8, sugar: null, sodium: 75 })
  })

  test('고를 수 있는 양의 단위', () => {
    expect(portionsOf(byId('P301-1'))).toEqual([
      { label: 'g', grams: 1 }, { label: '1회 제공량 (100g)', grams: 100 },
    ])
    expect(portionsOf(byId('D101-1'))).toEqual([{ label: 'g', grams: 1 }, { label: '1인분 (600g)', grams: 600 }])
    expect(portionsOf(byId('P401-1'))).toEqual([{ label: 'ml', grams: 1 }, { label: '1회 제공량 (240ml)', grams: 240 }])
    expect(portionsOf({ ...byId('P301-1'), serving: 70, pack: 210 })).toEqual([
      { label: 'g', grams: 1 }, { label: '1회 제공량 (70g)', grams: 70 }, { label: '1개 전체 (210g)', grams: 210 },
    ])
  })

  test('처음 먹는 음식의 기본 양: 1회 제공량, 1인분, 없으면 100', () => {
    expect(defaultAmount(byId('P301-1'), undefined)).toBe(100)
    expect(defaultAmount(byId('D101-1'), undefined)).toBe(600)
    expect(defaultAmount(byId('R201-1'), undefined)).toBe(100)
    expect(defaultAmount(byId('R201-1'), 180)).toBe(180)
  })

  test('끼니와 하루 합계', () => {
    const item = (f: Food, amount: number) => ({ foodId: f.id, name: f.name, unit: f.unit, amount, per100: f })
    expect(mealTotals([item(byId('R201-1'), 150), item(byId('P401-1'), 240)])).toEqual({
      kcal: 317.4, carb: 26.4, prot: 40.5, fat: 5.16, sugar: 24, sodium: 195,
    })
    expect(mealTotals([])).toEqual({ kcal: 0, carb: 0, prot: 0, fat: 0, sugar: 0, sodium: 0 })
  })
})

test('1g처럼 말이 안 되는 제공량·중량은 버린다 (원본에 "1개(497g)"처럼 적힌 것)', () => {
  const [f] = decodeFoods({ version: 'v', source: 's', foods: [['P9', '도시락', '', 150, 20, 6, 4, null, null, 0, 1, 497]] as never })
  expect(f.serving).toBeNull()
  expect(f.pack).toBe(497)
  expect(defaultAmount(f, undefined)).toBe(100)
  expect(portionsOf(f).map(p => p.grams)).toEqual([1, 497])
})

test('한 글자 검색도 업체명의 (주)에 걸리지 않는다', () => {
  const list = decodeFoods({ version: 'v', source: 's', foods: [
    ['P8', '고추장', '(주)대상', 200, 40, 5, 1, null, null, 0, null, null],
    ['P7', '주스', '', 40, 10, 0, 0, null, null, 1, null, null],
  ] as never })
  expect(searchFoods(list, [], '주').map(f => f.id)).toEqual(['P7'])
})

describe('가장 맞는 음식이 맨 위', () => {
  const list = decodeFoods({ version: 'v', source: 's', foods: [
    ['P1', '계란후라이도시락', '(주)가', 150, 20, 6, 5, 1, 300, 0, null, null],
    ['P2', '계란후라이모양젤리', '나', 300, 70, 0, 0, 50, 10, 0, null, null],
    ['P3', '냉동 계란 후라이', '다', 190, 1, 13, 15, 0, 200, 0, null, null],
    ['D1', '달걀부침(달걀후라이)', '가정식', 200, 1, 13, 15, 0, 220, 0, null, null],
    ['D2', '달걀후라이', '외식', 190, 1, 13, 15, 0, 210, 0, null, null],
    ['P4', 'ABC', '바나나식품', 50, 10, 1, 1, 5, 20, 0, null, null],
    ['P5', '냉동바나나', '라', 90, 22, 1, 0, 12, 1, 0, null, null],
    ['R1', '바나나_생것', '', 89, 23, 1, 0, 12, 1, 0, null, null],
    ['R2', '쇠고기_등심_생것', '', 200, 0, 20, 13, null, 50, 0, null, null],
    ['P6', '39치킨(닭가슴살)', '마', 250, 10, 20, 14, 1, 500, 0, null, null],
    ['R3', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null],
  ] as never })
  const ids = (q: string) => searchFoods(list, [], q).map(f => f.id)

  test('계란·달걀, 프라이·후라이를 같은 말로 보고, 이름이 딱 맞는 음식이 먼저다', () => {
    for (const q of ['계란후라이', '달걀후라이', '계란 프라이', '달걀프라이']) expect(ids(q).slice(0, 2)).toEqual(['D2', 'D1'])
  })

  test('띄어쓰기가 달라도 찾는다', () => {
    expect(ids('계란후라이')).toContain('P3')
  })

  test('딱 맞지 않으면 일반 음식(원재료·요리)이 가공식품보다 먼저, 업체 이름으로만 걸린 것은 맨 뒤', () => {
    expect(ids('바나나')).toEqual(['R1', 'P5', 'P4'])
  })

  test('소고기로 찾아도 쇠고기가 나온다', () => {
    expect(ids('소고기 등심')).toEqual(['R2'])
  })
})

test('가공식품 괄호 안의 맛 이름은 딱 맞는 이름으로 치지 않고, 닭가슴살로 닭고기 가슴살을 찾는다', () => {
  const list = decodeFoods({ version: 'v', source: 's', foods: [
    ['P6', '39치킨(닭가슴살)', '마', 250, 10, 20, 14, 1, 500, 0, null, null],
    ['R3', '닭고기_가슴살_생것', '', 106, 0, 23, 1.2, null, 50, 0, null, null],
  ] as never })
  expect(searchFoods(list, [], '닭가슴살').map(f => f.id)).toEqual(['R3', 'P6'])
})

test('먹은 음식과 계획 음식을 나눈다', () => {
  const base = { foodId: 'A', name: 'a', unit: 'g' as const, amount: 100, per100: { kcal: 100, carb: 0, prot: 0, fat: 0, sugar: null, sodium: null } }
  const items = [base, { ...base, foodId: 'B', planned: true as const }]
  expect(eatenItems(items).map(i => i.foodId)).toEqual(['A'])
  expect(plannedItems(items).map(i => i.foodId)).toEqual(['B'])
})

describe('초성 검색', () => {
  const ids = (q: string) => searchFoods(foods, [], q).map(f => f.id)
  test('자음만 적으면 초성으로 찾는다 (같은 말 맞춤 전 이름으로도)', () => {
    expect(ids('ㅂㄴㄴㅇㅇ')).toEqual(['P401-1'])
    expect(ids('ㄷㄱㅅ')).toContain('P301-1')
    expect(ids('ㄱㅊㅉㄱ')).toEqual(['D101-1'])
  })
  test('글자와 자음을 섞어도 되고, 낱말마다 따로 찾는다', () => {
    expect(ids('닭ㄱㅅ')).toContain('P301-1')
    expect(ids('ㄷㄱ ㄱㅇ')).toEqual(['R201-2'])
  })
  test('초성으로 시작하는 이름이 먼저다', () => {
    expect(ids('ㅂㄴ')[0]).toBe('P401-1')
  })
})

describe('목표에 맞게 고르기', () => {
  test('표시: 고단백·당 많음·나트륨 많음 (먹을 양 기준)', () => {
    expect(foodTags(byId('R201-2'), 100)).toEqual(['고단백'])
    expect(foodTags(byId('R201-2'), 20)).toEqual([])
    expect(foodTags(byId('P401-1'), 240)).toEqual(['당 많음'])
    expect(foodTags(byId('D101-1'), 600)).toEqual(['고단백', '나트륨 많음'])
  })
  test('정렬: 단백질 비율 순, 칼로리 적은 순, 맞는 순은 그대로', () => {
    const list = [byId('P401-1'), byId('R201-1'), byId('D101-1'), byId('R201-2')]
    expect(sortFoods(list, 'protein').map(f => f.id)).toEqual(['R201-1', 'R201-2', 'P301-1'].filter(id => list.some(f => f.id === id)).concat(['D101-1', 'P401-1']))
    expect(sortFoods(list, 'light').map(f => f.id)).toEqual(['D101-1', 'P401-1', 'R201-1', 'R201-2'])
    expect(sortFoods(list, 'match')).toBe(list)
  })
})
