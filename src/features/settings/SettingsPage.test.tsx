import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { exportBackup, lastBackupAt } from '@/db/backup'
import { db } from '@/db/db'
import { addMeal, addMealItem, saveMyFood } from '@/db/diet'
import { getDietTarget } from '@/db/dietTarget'
import { setBodyEntry } from '@/db/repo'
import { addItem, addRoutine, allRoutines, getSettings, listBodyMetrics, listExercises, sessionsOn, startSession, updateSettings } from '@/db/repo'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { BENCH, renderAt, resetDb, seedFinished } from '@/test/fixtures'
import { SettingsPage } from './SettingsPage'

beforeEach(resetDb)

test('기본 쉬는 시간을 바꾸면 저장되고 10초 아래로 내려가지 않는다', async () => {
  renderAt(<SettingsPage />)
  await userEvent.click(await screen.findByRole('button', { name: '기본 쉬는 시간 늘리기' }))
  expect(await screen.findByText('100초')).toBeInTheDocument()
  expect((await getSettings()).restDefaultSec).toBe(100)
  const minus = screen.getByRole('button', { name: '기본 쉬는 시간 줄이기' })
  for (let i = 0; i < 12; i++) await userEvent.click(minus)
  await waitFor(async () => expect((await getSettings()).restDefaultSec).toBe(10))
})

test('무게 증감 단위 1 / 2.5 / 5 중 고른다', async () => {
  renderAt(<SettingsPage />)
  const group = await screen.findByRole('radiogroup', { name: '무게 증감 단위' })
  expect(within(group).getByRole('radio', { name: '2.5' })).toBeChecked()
  await userEvent.click(within(group).getByRole('radio', { name: '5' }))
  await waitFor(async () => expect((await getSettings()).weightStep).toBe(5))
})

test('소리와 진동을 따로 끈다', async () => {
  renderAt(<SettingsPage />)
  await userEvent.click(await screen.findByRole('switch', { name: '끝나면 소리' }))
  await waitFor(async () => expect((await getSettings()).sound).toBe(false))
  expect((await getSettings()).vibrate).toBe(true)
  await userEvent.click(screen.getByRole('switch', { name: '끝나면 진동' }))
  await waitFor(async () => expect((await getSettings()).vibrate).toBe(false))
})

test('종목을 추가하면 그 부위 목록에 나온다', async () => {
  renderAt(<SettingsPage />)
  await userEvent.type(await screen.findByLabelText('새 종목 이름'), '머신 플라이')
  await userEvent.selectOptions(screen.getByLabelText('새 종목 부위'), 'chest')
  await userEvent.selectOptions(screen.getByLabelText('새 종목 기록 방식'), 'weight_reps')
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  await waitFor(async () => expect((await listExercises('chest')).some(e => e.name === '머신 플라이' && e.custom)).toBe(true))
  await waitFor(() => expect(screen.getByLabelText('새 종목 이름')).toHaveValue(''))
})

test('이름이 빈 종목은 추가되지 않고 이유를 알려 준다', async () => {
  renderAt(<SettingsPage />)
  const before = await db.exercises.count()
  await userEvent.type(await screen.findByLabelText('새 종목 이름'), '   ')
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  expect(await screen.findByText('종목 이름을 입력하세요.')).toBeInTheDocument()
  expect(await db.exercises.count()).toBe(before)
})

test('종목 즐겨찾기와 숨김', async () => {
  renderAt(<SettingsPage />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 즐겨찾기' }))
  await waitFor(async () => expect((await db.exercises.get(BENCH))?.favorite).toBe(true))
  await userEvent.click(screen.getByRole('button', { name: '벤치프레스 숨김' }))
  await waitFor(async () => expect((await db.exercises.get(BENCH))?.hidden).toBe(true))
  await waitFor(() => expect(screen.getByRole('button', { name: '벤치프레스 숨김' })).toHaveAttribute('aria-pressed', 'true'))
})

test('종목 이름 수정', async () => {
  renderAt(<SettingsPage />)
  await userEvent.click(await screen.findByRole('button', { name: '벤치프레스 이름 수정' }))
  const input = screen.getByLabelText('벤치프레스 새 이름')
  await userEvent.clear(input)
  await userEvent.type(input, '바벨 벤치{Enter}')
  await waitFor(async () => expect((await db.exercises.get(BENCH))?.name).toBe('바벨 벤치'))
})

test('관리 목록에서 영어 이름으로 다른 종목을 찾는다', async () => {
  renderAt(<SettingsPage />)
  await userEvent.type(await screen.findByRole('searchbox', { name: '관리할 종목 검색' }), 'zottman')
  expect(await screen.findByRole('button', { name: '조트만 컬 숨김' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '벤치프레스 숨김' })).not.toBeInTheDocument()
})

test('부위 이름과 색을 바꾸면 달력 범례에 반영된다', async () => {
  const view = renderAt(<SettingsPage />)
  fireEvent.change(await screen.findByLabelText('가슴 색'), { target: { value: '#112233' } })
  await waitFor(async () => expect((await getSettings()).partColors.chest).toBe('#112233'))
  const name = screen.getByLabelText('가슴 이름')
  await userEvent.clear(name)
  await userEvent.type(name, '흉부')
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).partNames.chest).toBe('흉부'))
  expect((await getSettings()).partColors.chest).toBe('#112233')
  view.unmount()
  renderAt(<CalendarPage />)
  expect(await screen.findByText('흉부')).toBeInTheDocument()
})

test('빈 부위 이름은 저장하지 않는다', async () => {
  renderAt(<SettingsPage />)
  const name = await screen.findByLabelText('등 이름')
  await userEvent.clear(name)
  await userEvent.tab()
  await waitFor(() => expect(name).toHaveValue('등'))
  expect((await getSettings()).partNames.back).toBe('등')
})

test('테마와 한 주 시작 요일', async () => {
  renderAt(<SettingsPage />)
  await userEvent.click(within(await screen.findByRole('radiogroup', { name: '테마' })).getByRole('radio', { name: '어둡게' }))
  await userEvent.click(within(screen.getByRole('radiogroup', { name: '한 주 시작' })).getByRole('radio', { name: '일요일' }))
  await waitFor(async () => expect((await getSettings()).weekStart).toBe(0))
  expect((await getSettings()).theme).toBe('dark')
})

test('스텝밀 거리 단위를 층으로 바꾼다', async () => {
  renderAt(<SettingsPage />)
  const group = await screen.findByRole('radiogroup', { name: '스텝밀 거리 단위' })
  expect(within(group).getByRole('radio', { name: 'km' })).toBeChecked()
  await userEvent.click(within(group).getByRole('radio', { name: '층' }))
  await waitFor(async () => expect((await db.exercises.get('cardio-stepmill'))?.distanceUnit).toBe('층'))
})

test('유산소 부위의 이름과 색도 바꿀 수 있다', async () => {
  renderAt(<SettingsPage />)
  expect(await screen.findByLabelText('유산소 이름')).toHaveValue('유산소')
  expect(screen.getByLabelText('유산소 색')).toBeInTheDocument()
})

test('시간으로 기록하는 종목과 유산소 종목을 추가할 수 있다', async () => {
  renderAt(<SettingsPage />)
  await userEvent.type(await screen.findByLabelText('새 종목 이름'), '로잉머신')
  await userEvent.selectOptions(screen.getByLabelText('새 종목 부위'), 'cardio')
  await userEvent.selectOptions(screen.getByLabelText('새 종목 기록 방식'), 'time_distance')
  await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
  await waitFor(async () => expect((await listExercises('cardio')).some(e => e.name === '로잉머신' && e.mode === 'time_distance')).toBe(true))
})

describe('스트레칭 설정', () => {
  async function openShoulder() {
    renderAt(<SettingsPage />)
    await userEvent.selectOptions(await screen.findByLabelText('스트레칭 부위'), 'shoulder')
  }

  test('운동 전·후 구분을 바꾼다', async () => {
    await openShoulder()
    const group = await screen.findByRole('radiogroup', { name: '팔 돌리기 언제' })
    expect(within(group).getByRole('radio', { name: '전' })).toBeChecked()
    await userEvent.click(within(group).getByRole('radio', { name: '후' }))
    await waitFor(async () => expect((await db.stretches.get('Arm_Circles'))?.when).toBe('post'))
  })

  test('동작별 시간을 바꾸고 숨길 수 있다', async () => {
    await openShoulder()
    await userEvent.click(await screen.findByRole('button', { name: '팔 돌리기 시간 늘리기' }))
    await waitFor(async () => expect((await db.stretches.get('Arm_Circles'))?.sec).toBe(40))
    await userEvent.click(screen.getByRole('button', { name: '팔 돌리기 숨김' }))
    await waitFor(async () => expect((await db.stretches.get('Arm_Circles'))?.hidden).toBe(true))
  })

  test('전·후 둘 다로 바꿀 수 있다', async () => {
    await openShoulder()
    await userEvent.click(within(await screen.findByRole('radiogroup', { name: '팔 돌리기 언제' })).getByRole('radio', { name: '둘 다' }))
    await waitFor(async () => expect((await db.stretches.get('Arm_Circles'))?.when).toBe('both'))
  })

  test('처음에는 항상 보여 주는 동작(무릎 관리) 목록이 보이고, 끄고 켤 수 있다', async () => {
    renderAt(<SettingsPage />)
    expect(await screen.findByLabelText('스트레칭 부위')).toHaveValue('pinned')
    const pin = await screen.findByRole('button', { name: '대퇴사두 스트레칭 항상 보여 주기' })
    expect(pin).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(pin)
    await waitFor(async () => expect((await db.stretches.get('Quad_Stretch'))?.pinned).toBe(false))
  })

  test('스트레칭을 직접 추가한다', async () => {
    await openShoulder()
    await userEvent.type(screen.getByLabelText('새 스트레칭 이름'), '문틀 어깨 스트레칭')
    await userEvent.click(screen.getByRole('button', { name: '스트레칭 추가' }))
    await waitFor(async () =>
      expect(await db.stretches.filter(s => s.name === '문틀 어깨 스트레칭').first()).toMatchObject({ part: 'shoulder', when: 'post', custom: true }))
  })

  test('이름이 빈 스트레칭은 추가되지 않는다', async () => {
    await openShoulder()
    await userEvent.click(screen.getByRole('button', { name: '스트레칭 추가' }))
    expect(await screen.findByText('스트레칭 이름을 입력하세요.')).toBeInTheDocument()
    expect(await db.stretches.count()).toBe(136)
  })
})

describe('신체 항목 설정', () => {
  test('항목을 추가한다', async () => {
    renderAt(<SettingsPage />)
    await userEvent.type(await screen.findByLabelText('새 신체 항목 이름'), '허리둘레')
    await userEvent.type(screen.getByLabelText('새 신체 항목 단위'), 'cm')
    await userEvent.click(screen.getByRole('button', { name: '신체 항목 추가' }))
    await waitFor(async () => expect((await listBodyMetrics()).map(m => [m.name, m.unit])).toContainEqual(['허리둘레', 'cm']))
  })

  test('이름이 비면 추가하지 않는다', async () => {
    renderAt(<SettingsPage />)
    await userEvent.click(await screen.findByRole('button', { name: '신체 항목 추가' }))
    expect(await screen.findByText('항목 이름을 입력하세요.')).toBeInTheDocument()
    expect(await listBodyMetrics()).toHaveLength(3)
  })

  test('항목을 숨긴다', async () => {
    renderAt(<SettingsPage />)
    await userEvent.click(await screen.findByRole('button', { name: '체지방률 숨김' }))
    await waitFor(async () => expect((await listBodyMetrics()).find(m => m.id === 'fat')?.hidden).toBe(true))
  })
})

describe('백업과 복원', () => {
  let saved: { name: string; text: string } | null
  beforeEach(() => {
    saved = null
    // 브라우저의 파일 저장을 흉내 낸다: 만들어진 파일의 이름과 내용을 받아 둔다
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved = { name: this.download, text: '' }
    })
  })
  afterEach(() => vi.restoreAllMocks())

  const backupOf = async () => new File([JSON.stringify(await exportBackup(Date.now()))], 'backup.json', { type: 'application/json' })

  test('백업한 적이 없으면 그렇게 알려 주고, 내보내면 파일이 저장되고 날짜가 남는다', async () => {
    await seedFinished('2026-11-20', [[BENCH, [[60, 10]]]])
    renderAt(<SettingsPage />)
    expect(await screen.findByText('아직 백업한 적이 없습니다.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '파일로 백업' }))
    await waitFor(() => expect(saved?.name).toMatch(/^운동기록-백업-\d{4}-\d{2}-\d{2}\.json$/))
    expect(await screen.findByText(/마지막 백업: 오늘/)).toBeInTheDocument()
    expect(await lastBackupAt()).not.toBeNull()
  })

  test('백업 파일을 고르면 무엇이 바뀌는지 보여 주고, 확인해야 복원한다', async () => {
    await seedFinished('2026-11-20', [[BENCH, [[60, 10]]]])
    await updateSettings({ restDefaultSec: 120 })
    const file = await backupOf()
    await db.sessions.clear()
    await updateSettings({ restDefaultSec: 60 })

    renderAt(<SettingsPage />)
    await userEvent.upload(await screen.findByLabelText('백업 파일 고르기'), file)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/운동 1건/)).toBeInTheDocument()
    expect(await sessionsOn('2026-11-20')).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: '복원' }))
    expect(await screen.findByText('복원했습니다.', undefined, { timeout: 12_000 })).toBeInTheDocument()
    expect(await sessionsOn('2026-11-20')).toHaveLength(1)
    expect((await getSettings()).restDefaultSec).toBe(120)
  })

  test('취소하면 아무것도 바뀌지 않는다', async () => {
    const file = await backupOf()
    await seedFinished('2026-11-21', [[BENCH, [[60, 10]]]])
    renderAt(<SettingsPage />)
    await userEvent.upload(await screen.findByLabelText('백업 파일 고르기'), file)
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }))
    expect(await sessionsOn('2026-11-21')).toHaveLength(1)
  })

  test('백업이 아닌 파일은 이유를 알려 주고 받지 않는다', async () => {
    await seedFinished('2026-11-21', [[BENCH, [[60, 10]]]])
    renderAt(<SettingsPage />)
    await userEvent.upload(await screen.findByLabelText('백업 파일 고르기'), new File(['hello'], 'x.json', { type: 'application/json' }))
    expect(await screen.findByText('백업 파일이 아닙니다. 이 앱에서 내보낸 .json 파일을 골라 주세요.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await sessionsOn('2026-11-21')).toHaveLength(1)
  })
})

describe('백업과 복원의 안전장치', () => {
  afterEach(() => vi.restoreAllMocks())

  test('파일 저장에 실패하면 알려 주고 백업한 것으로 치지 않는다', async () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error('blocked')
    })
    renderAt(<SettingsPage />)
    await userEvent.click(await screen.findByRole('button', { name: '파일로 백업' }))
    expect(await screen.findByText('백업 파일을 저장하지 못했습니다. 다시 해 보세요.')).toBeInTheDocument()
    expect(await lastBackupAt()).toBeNull()
  })

  test('진행 중인 운동이 있으면 복원 전에 따로 경고한다', async () => {
    const file = new File([JSON.stringify(await exportBackup(Date.now()))], 'backup.json', { type: 'application/json' })
    await addItem((await startSession(Date.now())).id, BENCH)
    localStorage.setItem('stopwatch:live:abc:0', '{"index":0,"startAt":1}')
    renderAt(<SettingsPage />)
    await userEvent.upload(await screen.findByLabelText('백업 파일 고르기'), file)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('지금 진행 중인 운동도 함께 사라집니다.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '복원' }))
    await screen.findByText('복원했습니다.', undefined, { timeout: 12_000 })
    expect(localStorage.getItem('stopwatch:live:abc:0')).toBeNull()
  })

  test('터무니없이 큰 파일은 읽지 않는다', async () => {
    const big = new File(['x'], 'big.json', { type: 'application/json' })
    Object.defineProperty(big, 'size', { value: 60 * 1024 * 1024 })
    renderAt(<SettingsPage />)
    await userEvent.upload(await screen.findByLabelText('백업 파일 고르기'), big)
    expect(await screen.findByText('파일이 너무 큽니다. 이 앱에서 내보낸 백업 파일이 맞는지 확인해 주세요.')).toBeInTheDocument()
  })
})

describe('식단 목표', () => {
  test('몸 정보를 넣으면 목표를 계산해 보여 주고, 저장하면 그대로 쓴다', async () => {
    await setBodyEntry('weight', '2026-11-27', 72)
    renderAt(<SettingsPage />)
    const group = await screen.findByRole('region', { name: '식단 목표' })
    await userEvent.selectOptions(await within(group).findByLabelText('성별'), 'male')
    await userEvent.type(within(group).getByLabelText('나이'), '35')
    await userEvent.type(within(group).getByLabelText('키 (cm)'), '175')
    expect(within(group).getByLabelText('몸무게 (kg)')).toHaveAttribute('placeholder', '신체 탭의 최근 몸무게 72kg')
    await userEvent.selectOptions(within(group).getByLabelText('활동량'), '2')
    await userEvent.selectOptions(within(group).getByLabelText('목표'), 'lose')
    expect(await within(group).findByText('계산한 목표: 2,050kcal · 탄수화물 240g · 단백질 144g · 지방 57g')).toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: '목표 저장' }))
    await waitFor(async () => expect((await getDietTarget()).profile).toMatchObject({ sex: 'male', age: 35, height: 175, weight: null, activity: 2, goal: 'lose' }))
  })

  test('칸을 직접 적으면 그 값이 계산값 대신 쓰인다', async () => {
    renderAt(<SettingsPage />)
    const group = await screen.findByRole('region', { name: '식단 목표' })
    await userEvent.type(await within(group).findByLabelText('직접 정한 칼로리 (kcal)'), '2300')
    await userEvent.type(within(group).getByLabelText('직접 정한 단백질 (g)'), '150')
    await userEvent.click(within(group).getByRole('button', { name: '목표 저장' }))
    await waitFor(async () => expect((await getDietTarget()).manual).toEqual({ kcal: 2300, prot: 150, carb: null, fat: null }))
  })

  test('몸 정보를 일부만 채우면 저장하지 않고 알려 준다', async () => {
    renderAt(<SettingsPage />)
    const group = await screen.findByRole('region', { name: '식단 목표' })
    await userEvent.type(await within(group).findByLabelText('나이'), '35')
    await userEvent.click(within(group).getByRole('button', { name: '목표 저장' }))
    expect(await within(group).findByText('목표를 계산하려면 성별·나이·키·활동량·목표를 모두 채우거나, 모두 비워 두세요.')).toBeInTheDocument()
    expect((await getDietTarget()).profile).toBeNull()
  })

  test('키를 m로 적으면 cm로 적으라고 알려 준다', async () => {
    renderAt(<SettingsPage />)
    const group = await screen.findByRole('region', { name: '식단 목표' })
    await userEvent.selectOptions(await within(group).findByLabelText('성별'), 'male')
    await userEvent.type(within(group).getByLabelText('나이'), '35')
    await userEvent.type(within(group).getByLabelText('키 (cm)'), '1.75')
    await userEvent.selectOptions(within(group).getByLabelText('활동량'), '2')
    await userEvent.selectOptions(within(group).getByLabelText('목표'), 'keep')
    await userEvent.click(within(group).getByRole('button', { name: '목표 저장' }))
    expect(await within(group).findByText('키는 cm로 적어 주세요 (예: 175).')).toBeInTheDocument()
  })

  test('숫자가 아닌 값은 저장하지 않고 알려 준다', async () => {
    renderAt(<SettingsPage />)
    const group = await screen.findByRole('region', { name: '식단 목표' })
    await userEvent.type(await within(group).findByLabelText('직접 정한 칼로리 (kcal)'), 'abc')
    await userEvent.click(within(group).getByRole('button', { name: '목표 저장' }))
    expect(await within(group).findByText('직접 정한 칼로리는 0보다 큰 숫자로 적거나 비워 두세요.')).toBeInTheDocument()
  })
})

test('내 음식을 지울 수 있다', async () => {
  await saveMyFood({ name: '내 도시락', unit: 'g', serving: 300, ingredients: null, kcal: 150, carb: 15, prot: 12, fat: 4, sugar: null, sodium: null })
  renderAt(<SettingsPage />)
  await userEvent.click(await screen.findByRole('button', { name: '내 도시락 지우기' }))
  await waitFor(async () => expect(await db.myFoods.count()).toBe(0))
})

test('내 음식 이름의 오타를 고치면 이미 기록한 끼니의 이름도 바뀐다', async () => {
  const food = await saveMyFood({ name: '내 도시락ㄱ', unit: 'g', serving: 300, ingredients: null, kcal: 150, carb: 15, prot: 12, fat: 4, sugar: null, sodium: null })
  const meal = await addMeal('2026-12-07', 1)
  await addMealItem(meal.id, { foodId: food.id, name: food.name, unit: 'g', amount: 300, per100: { kcal: 150, carb: 15, prot: 12, fat: 4, sugar: null, sodium: null } })
  renderAt(<SettingsPage />)
  const box = await screen.findByLabelText('내 도시락ㄱ 이름')
  await userEvent.clear(box)
  await userEvent.type(box, '내 도시락')
  await userEvent.tab()
  await waitFor(async () => expect((await db.myFoods.get(food.id))?.name).toBe('내 도시락'))
  expect((await db.meals.get(meal.id))?.items[0].name).toBe('내 도시락')
  // 빈 이름은 받지 않는다
  const again = await screen.findByLabelText('내 도시락 이름')
  await userEvent.clear(again)
  await userEvent.tab()
  expect(again).toHaveValue('내 도시락')
  expect((await db.myFoods.get(food.id))?.name).toBe('내 도시락')
})

test('루틴 이름을 바꾸고 지운다', async () => {
  await addRoutine({ part: 'chest', name: '가슴 루틴 1', exerciseIds: [BENCH] })
  renderAt(<SettingsPage />)
  const box = await screen.findByLabelText('가슴 루틴 1 이름')
  await userEvent.clear(box)
  await userEvent.type(box, '가슴 강하게')
  await userEvent.tab()
  await waitFor(async () => expect((await allRoutines()).map(r => r.name)).toEqual(['가슴 강하게']))
  await userEvent.click(await screen.findByRole('button', { name: '가슴 강하게 지우기' }))
  await waitFor(async () => expect(await allRoutines()).toEqual([]))
})

test('루틴 종목이 순서대로, 저장된 세트 수와 함께 보인다', async () => {
  const set = { weight: 60, reps: 8, sec: null, km: null, done: false }
  await addRoutine({ part: 'chest', name: '가슴 C', exerciseIds: [BENCH, 'Dumbbell_Flyes'], sets: { [BENCH]: [set, set, set] } })
  renderAt(<SettingsPage />, '/settings')
  const list = await screen.findByRole('list', { name: '가슴 C 종목 순서' })
  expect(within(list).getAllByRole('listitem').map(li => li.textContent)).toEqual(['1벤치프레스3세트', '2덤벨 플라이지난 기록'])
})

test('루틴 세트 수에 워밍업은 넣지 않는다', async () => {
  const set = { weight: 60, reps: 8, sec: null, km: null, done: false }
  await addRoutine({ part: 'chest', name: '가슴 W', exerciseIds: [BENCH], sets: { [BENCH]: [{ ...set, kind: 'warmup' as const }, set, set] } })
  renderAt(<SettingsPage />, '/settings')
  const list = await screen.findByRole('list', { name: '가슴 W 종목 순서' })
  expect(within(list).getByRole('listitem')).toHaveTextContent('2세트')
})
