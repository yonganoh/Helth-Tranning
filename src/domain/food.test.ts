import { decodeFoods, defaultAmount, displayName, mealTotals, nutritionFor, portionsOf, searchFoods, type Food } from './food'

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
