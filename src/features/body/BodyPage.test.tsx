import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { allBodyEntries, setBodyEntry, updateBodyMetric } from '@/db/repo'
import { renderAt, resetDb } from '@/test/fixtures'
import { BodyPage } from './BodyPage'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0))
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const card = (name: string) => screen.findByRole('region', { name })

test('항목마다 카드가 있고 기록이 없으면 그렇게 알려 준다', async () => {
  renderAt(<BodyPage />, '/body')
  for (const name of ['몸무게', '골격근량', '체지방률']) expect(within(await card(name)).getByText('기록 없음')).toBeInTheDocument()
})

test('오늘 값을 적으면 카드에 나온다', async () => {
  renderAt(<BodyPage />, '/body')
  await userEvent.click(await screen.findByRole('button', { name: '기록 추가' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByLabelText('날짜')).toHaveValue('2026-11-28')
  await userEvent.type(within(dialog).getByLabelText('몸무게 (kg)'), '72.4')
  await userEvent.type(within(dialog).getByLabelText('체지방률 (%)'), '17,8')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await within(await card('몸무게')).findByText('72.4')).toBeInTheDocument()
  expect((await allBodyEntries()).map(e => `${e.metricId}=${e.value}`).sort()).toEqual(['fat=17.8', 'weight=72.4'])
})

test('최근 30일의 변화를 보여 준다', async () => {
  await setBodyEntry('weight', '2026-11-03', 73.5)
  await setBodyEntry('weight', '2026-11-27', 72.4)
  await setBodyEntry('weight', '2026-09-01', 75)
  renderAt(<BodyPage />, '/body')
  const c = await card('몸무게')
  expect(await within(c).findByText('72.4')).toBeInTheDocument()
  expect(within(c).getByText('최근 30일 -1.1kg')).toBeInTheDocument()
  expect(within(c).getByText('11월 27일 기록')).toBeInTheDocument()
})

test('이미 적은 날짜를 고르면 값이 채워지고, 비우고 저장하면 지워진다', async () => {
  await setBodyEntry('weight', '2026-11-20', 73)
  renderAt(<BodyPage />, '/body')
  await userEvent.click(await screen.findByRole('button', { name: '기록 추가' }))
  const dialog = await screen.findByRole('dialog')
  const date = within(dialog).getByLabelText('날짜')
  await userEvent.clear(date)
  await userEvent.type(date, '2026-11-20')
  const weight = within(dialog).getByLabelText('몸무게 (kg)')
  await waitFor(() => expect(weight).toHaveValue('73'))
  await userEvent.clear(weight)
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  await waitFor(async () => expect(await allBodyEntries()).toEqual([]))
})

test('숫자가 아닌 값은 저장하지 않고 알려 준다', async () => {
  renderAt(<BodyPage />, '/body')
  await userEvent.click(await screen.findByRole('button', { name: '기록 추가' }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.type(within(dialog).getByLabelText('몸무게 (kg)'), 'abc')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await within(dialog).findByText('몸무게 값은 0보다 큰 숫자로 적어 주세요.')).toBeInTheDocument()
  expect(await allBodyEntries()).toEqual([])
})

test('숨긴 항목은 보이지 않는다', async () => {
  await updateBodyMetric('fat', { hidden: true })
  renderAt(<BodyPage />, '/body')
  await card('몸무게')
  expect(screen.queryByRole('region', { name: '체지방률' })).not.toBeInTheDocument()
})

test('표로 보기에서 지난 기록을 최근 순으로 본다', async () => {
  await setBodyEntry('weight', '2026-11-03', 73.5)
  await setBodyEntry('weight', '2026-11-27', 72.4)
  renderAt(<BodyPage />, '/body')
  const c = await card('몸무게')
  await waitFor(() => expect(within(c).getAllByRole('row').map(r => r.textContent)).toEqual(['날짜몸무게', '11월 27일72.4kg', '11월 3일73.5kg']))
})

test('값을 적은 뒤 날짜를 바꿔도 적은 값은 남는다', async () => {
  await setBodyEntry('muscle', '2026-11-20', 33.5)
  renderAt(<BodyPage />, '/body')
  await userEvent.click(await screen.findByRole('button', { name: '기록 추가' }))
  const dialog = await screen.findByRole('dialog')
  await userEvent.type(within(dialog).getByLabelText('몸무게 (kg)'), '72.4')
  const date = within(dialog).getByLabelText('날짜')
  await userEvent.clear(date)
  await userEvent.type(date, '2026-11-20')
  expect(within(dialog).getByLabelText('몸무게 (kg)')).toHaveValue('72.4')
  await waitFor(() => expect(within(dialog).getByLabelText('골격근량 (kg)')).toHaveValue('33.5'))
})

test('너무 작거나 터무니없이 큰 값은 저장하지 않는다', async () => {
  renderAt(<BodyPage />, '/body')
  await userEvent.click(await screen.findByRole('button', { name: '기록 추가' }))
  const dialog = await screen.findByRole('dialog')
  const weight = within(dialog).getByLabelText('몸무게 (kg)')
  await userEvent.type(weight, '0.001')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await within(dialog).findByText('몸무게 값은 0보다 큰 숫자로 적어 주세요.')).toBeInTheDocument()
  await userEvent.clear(weight)
  await userEvent.type(weight, '1e9')
  await userEvent.click(within(dialog).getByRole('button', { name: '저장' }))
  expect(await within(dialog).findByText('몸무게 값이 너무 큽니다. 다시 확인해 주세요.')).toBeInTheDocument()
  expect(await allBodyEntries()).toEqual([])
})

test('기록이 많으면 최근 6개만 보이고, 더 보기로 전부 볼 수 있다', async () => {
  for (let d = 1; d <= 9; d++) await setBodyEntry('weight', `2026-11-0${d}`, 70 + d / 10)
  renderAt(<BodyPage />, '/body')
  const c = await card('몸무게')
  await waitFor(() => expect(within(c).getAllByRole('row')).toHaveLength(7))
  await userEvent.click(within(c).getByRole('button', { name: '이전 기록 3개 더 보기' }))
  expect(within(c).getAllByRole('row')).toHaveLength(10)
})

test('주소에 날짜를 주면 그 날짜로 기록 창이 바로 열린다', async () => {
  renderAt(<BodyPage />, '/body?add=2026-11-20')
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByLabelText('날짜')).toHaveValue('2026-11-20')
})
