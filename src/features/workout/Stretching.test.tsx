import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { db } from '@/db/db'
import { addItem, getActiveSession, sessionsOn, setMainItem, startSession, updateSession, updateSettings } from '@/db/repo'
import * as alarm from '@/lib/alarm'
import { renderAt, resetDb, seedFinished } from '@/test/fixtures'
import { StretchList } from './StretchList'
import { WorkoutPage } from './WorkoutPage'

vi.mock('@/lib/alarm', () => ({ notifyState: vi.fn(() => 'unsupported'), askNotify: vi.fn(async () => 'granted'), notifyRestRunning: vi.fn(async () => true), clearRestNotice: vi.fn(async () => {}), notifyRestEnd: vi.fn(async () => true), audioRunning: vi.fn(() => true), primeAudio: vi.fn(), playBeep: vi.fn(), scheduleBeep: vi.fn(() => null), vibrate: vi.fn(), keepAwake: vi.fn(async () => {}) }))

const NOW = new Date(2026, 10, 28, 9, 0).getTime()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(NOW)
  vi.clearAllMocks()
  sessionStorage.clear()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const pass = (ms: number) =>
  act(() => {
    vi.setSystemTime(Date.now() + ms)
    vi.advanceTimersByTime(300)
  })

async function pickSquat() {
  await userEvent.click(await screen.findByRole('button', { name: /^스쿼트 Barbell Squat/ }))
  await screen.findByRole('heading', { name: '스쿼트' })
}

describe('준비 스트레칭', () => {
  test('부위를 고르면 그 부위 준비 스트레칭이 4개까지 먼저 나온다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    expect(await screen.findByRole('heading', { name: '하체 준비 스트레칭' })).toBeInTheDocument()
    const checks = screen.getAllByRole('button', { name: / 완료$/ })
    expect(checks.length).toBeGreaterThanOrEqual(2)
    expect(checks.length).toBeLessThanOrEqual(6) // 그 부위 4개까지 + 항상 보여 주는 동작
  })

  test('체크한 동작은 종목을 고른 뒤 그날 운동에 남는다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click((await screen.findAllByRole('button', { name: / 완료$/ }))[0])
    await userEvent.click(screen.getByRole('button', { name: '종목 고르기' }))
    await pickSquat()
    await waitFor(async () => expect((await getActiveSession())?.stretchPre).toHaveLength(1))
  })

  test('건너뛰면 바로 종목 목록이 나오고 아무것도 남지 않는다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
    await pickSquat()
    expect((await getActiveSession())?.stretchPre).toEqual([])
  })

  test('같은 부위를 다시 고르면 다시 묻지 않는다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
    await pickSquat()
    await userEvent.click(screen.getByRole('button', { name: '종목 추가' }))
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    expect(await screen.findByRole('searchbox', { name: '종목 검색' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '하체 준비 스트레칭' })).not.toBeInTheDocument()
  })

  test('지난 날짜 기록을 추가할 때는 묻지 않는다', async () => {
    renderAt(<WorkoutPage />, '/workout?date=2026-11-20')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    expect(await screen.findByRole('searchbox', { name: '종목 검색' })).toBeInTheDocument()
  })
})

describe('준비 스트레칭이 운동에 남는 방식', () => {
  test('종목을 고르기 전에 체크한 동작도 화면을 나갔다 와도 남는다', async () => {
    const view = renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click((await screen.findAllByRole('button', { name: / 완료$/ }))[0])
    await waitFor(async () => expect((await getActiveSession())?.stretchPre).toHaveLength(1))
    view.unmount()
    renderAt(<WorkoutPage />, '/workout')
    await screen.findByRole('button', { name: /^하체/ })
    expect((await getActiveSession())?.stretchPre).toHaveLength(1)
  })

  test('이미 한 부위는 화면을 나갔다 와도 다시 묻지 않는다', async () => {
    const view = renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
    await pickSquat()
    view.unmount()
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: '종목 추가' }))
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    expect(await screen.findByRole('searchbox', { name: '종목 검색' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '하체 준비 스트레칭' })).not.toBeInTheDocument()
  })
})

describe('마무리 스트레칭', () => {
  test('끝낼 때 그날 한 부위의 스트레칭이 나오고 체크한 것이 저장된다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
    await pickSquat()
    await userEvent.click(screen.getByRole('button', { name: '1세트 완료' }))
    await userEvent.click(screen.getByRole('button', { name: '운동 끝내기' }))
    const section = await screen.findByRole('region', { name: '마무리 스트레칭' })
    const checks = within(section).getAllByRole('button', { name: / 완료$/ })
    expect(checks.length).toBeGreaterThanOrEqual(2)
    expect(checks.length).toBeLessThanOrEqual(7) // 부위당 3개까지 + 항상 보여 주는 동작
    await userEvent.click(checks[0])
    await userEvent.click(checks[1])
    await userEvent.click(screen.getByRole('button', { name: '저장하고 달력 보기' }))
    await waitFor(async () => expect((await sessionsOn('2026-11-28'))[0]?.stretchPost).toHaveLength(2))
  })
})

describe('스트레칭 타이머', () => {
  function Harness() {
    const [checked, setChecked] = useState<string[]>([])
    const stretches = [
      { id: 'Arm_Circles', name: '팔 돌리기', nameEn: 'Arm Circles', part: 'shoulder' as const, when: 'pre' as const, sec: 30, images: ['Arm_Circles/0.jpg'], order: 1, pinned: false, custom: false, hidden: false, seedName: null },
    ]
    return <StretchList stretches={stretches} checked={checked} onToggle={id => setChecked(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]))} />
  }

  test('동작을 누르면 사진과 30초 타이머가 뜨고, 끝나면 알리고 체크된다', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /^팔 돌리기 30초/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('img', { name: '팔 돌리기 자세 1' })).toBeInTheDocument()
    expect(within(dialog).getByRole('timer')).toHaveTextContent('0:30')
    await userEvent.click(within(dialog).getByRole('button', { name: '시작' }))
    await pass(10_000)
    expect(within(dialog).getByRole('timer')).toHaveTextContent('0:20')
    await pass(20_000)
    expect(alarm.playBeep).toHaveBeenCalledTimes(1)
    expect(alarm.vibrate).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: '팔 돌리기 완료', hidden: true })).toHaveAttribute('aria-pressed', 'true'))
  })

  test('소리를 끈 설정이면 소리 없이 진동만 한다', async () => {
    await updateSettings({ sound: false })
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /^팔 돌리기 30초/ }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '시작' }))
    await pass(30_000)
    expect(alarm.playBeep).not.toHaveBeenCalled()
    expect(alarm.vibrate).toHaveBeenCalledTimes(1)
  })

  test('시간을 바꾸면 그 동작에 저장된다', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /^팔 돌리기 30초/ }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '시간 늘리기' }))
    await waitFor(async () => expect((await db.stretches.get('Arm_Circles'))?.sec).toBe(40))
  })

  test('체크만 눌러도 완료 표시가 된다', async () => {
    render(<Harness />)
    const check = screen.getByRole('button', { name: '팔 돌리기 완료' })
    await userEvent.click(check)
    expect(check).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('스트레칭 타이머 멈춤과 화면 유지', () => {
  function One() {
    const stretches = [
      { id: 'Arm_Circles', name: '팔 돌리기', nameEn: 'Arm Circles', part: 'shoulder' as const, when: 'pre' as const, sec: 30, images: [], order: 1, pinned: false, custom: false, hidden: false, seedName: null },
    ]
    return <StretchList stretches={stretches} checked={[]} onToggle={() => {}} />
  }

  test('멈춤은 남은 시간을 유지하고, 계속을 누르면 이어서 센다', async () => {
    render(<One />)
    await userEvent.click(screen.getByRole('button', { name: /^팔 돌리기 30초/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: '시작' }))
    await pass(10_000)
    await userEvent.click(within(dialog).getByRole('button', { name: '멈춤' }))
    await pass(60_000)
    expect(within(dialog).getByRole('timer')).toHaveTextContent('0:20')
    expect(alarm.playBeep).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: '계속' }))
    await pass(20_000)
    expect(alarm.playBeep).toHaveBeenCalledTimes(1)
  })

  test('타이머 창이 떠 있는 동안 화면이 꺼지지 않게 요청한다', async () => {
    render(<One />)
    await userEvent.click(screen.getByRole('button', { name: /^팔 돌리기 30초/ }))
    await screen.findByRole('dialog')
    expect(alarm.keepAwake).toHaveBeenLastCalledWith(true)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(alarm.keepAwake).toHaveBeenLastCalledWith(false))
  })
})

describe('무릎 관리와 영상 찾기', () => {
  test('가슴 운동을 해도 준비 스트레칭 맨 위에 무릎 관리 동작이 나온다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
    await screen.findByRole('heading', { name: '가슴 준비 스트레칭' })
    const names = screen.getAllByRole('button', { name: / 완료$/ }).map(b => b.getAttribute('aria-label'))
    expect(names.slice(0, 2)).toEqual(['대퇴사두 폼롤러 완료', '장경인대 폼롤러 완료'])
  })

  test('타이머 창에서 유튜브 영상 찾기로 갈 수 있다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
    await userEvent.click(await screen.findByRole('button', { name: /^대퇴사두 폼롤러.*30초/ }))
    const link = within(await screen.findByRole('dialog')).getByRole('link', { name: '영상 찾기 (유튜브)' })
    expect(link).toHaveAttribute('href', expect.stringContaining('youtube.com/results?search_query='))
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('Quadriceps-SMR')
    expect(link).toHaveAttribute('target', '_blank')
  })
})

describe('카드 목록의 스트레칭 카드', () => {
  test('운동 중에도 맨 위 스트레칭 카드를 펼쳐 준비·마무리 스트레칭을 체크할 수 있다', async () => {
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    await userEvent.click(await screen.findByRole('button', { name: '건너뛰기' }))
    await pickSquat()
    const card = screen.getByRole('region', { name: '스트레칭' })
    expect(within(card).getByText('준비 0 · 마무리 0')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: '스트레칭 펼치기' }))
    const pre = within(card).getByRole('group', { name: '준비 스트레칭' })
    await userEvent.click(within(pre).getAllByRole('button', { name: / 완료$/ })[0])
    await waitFor(async () => expect((await getActiveSession())?.stretchPre).toHaveLength(1))
    const post = within(card).getByRole('group', { name: '마무리 스트레칭' })
    await userEvent.click(within(post).getAllByRole('button', { name: / 완료$/ })[0])
    await waitFor(async () => expect((await getActiveSession())?.stretchPost).toHaveLength(1))
    expect(await within(card).findByText('준비 1 · 마무리 1')).toBeInTheDocument()
  })
})

test('루마니안 데드리프트를 메인으로 한 날 마무리 스트레칭은 햄스트링 동작이 먼저다', async () => {
  const s = await startSession(NOW)
  await addItem(s.id, 'Romanian_Deadlift')
  await addItem(s.id, 'Leg_Extensions')
  await setMainItem(s.id, 0)
  await updateSession(s.id, x => ({ ...x, items: x.items.map(it => ({ ...it, sets: it.sets.map(st => ({ ...st, done: true })) })) }))
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: '운동 끝내기' }))
  const section = await screen.findByRole('region', { name: '마무리 스트레칭' })
  const names = within(section).getAllByRole('button', { name: /완료$/ }).map(b => b.getAttribute('aria-label')!.replace(/ 완료$/, ''))
  // 항상 보이는 무릎 관리 동작 다음 첫 동작은 햄스트링을 주로 늘린다
  const rows = await db.stretches.toArray()
  const byName = (n: string) => rows.find(r => r.name === n)
  const picked = names.map(byName).filter(r => r && !r.pinned)
  expect(picked[0]?.muscles?.[0]).toBe('hamstrings')
  // 하지 않은 가슴·어깨 동작은 없다
  for (const row of picked) expect(['chest', 'shoulders']).not.toContain(row?.muscles?.[0])
})

test('계획이 없어도 지난번 그 부위 운동(메인 포함)에 맞춰 준비 스트레칭을 고른다', async () => {
  const past = await seedFinished('2026-11-25', [['Leg_Extensions', [[30, 12]]], ['Romanian_Deadlift', [[60, 8]]]])
  await updateSession(past.id, x => ({ ...x, items: x.items.map(it => (it.exerciseId === 'Romanian_Deadlift' ? { ...it, main: true } : it)) }))
  renderAt(<WorkoutPage />, '/workout')
  await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
  expect(await screen.findByRole('heading', { name: '하체 준비 스트레칭' })).toBeInTheDocument()
  expect(await screen.findByText(/^지난 하체 운동의 데드리프트에 맞춰 골랐습니다/)).toBeInTheDocument()
  // 늘 보이는 무릎 관리 동작 다음 첫 동작은 햄스트링을 주로 늘린다
  const rows = await db.stretches.toArray()
  const picked = screen.getAllByRole('button', { name: /완료$/ })
    .map(b => rows.find(r => r.name === b.getAttribute('aria-label')!.replace(/ 완료$/, '')))
    .filter(r => r && !r.pinned)
  expect(picked[0]?.muscles?.[0]).toBe('hamstrings')
})

describe('주요 종목 운동 전 루틴', () => {
  test('스쿼트를 계획한 하체 날은 폼롤러 → 가동성 → 활성화 순서로 나오고, 가동성은 횟수로 보인다', async () => {
    await seedFinished('2026-11-25', [['Barbell_Squat', [[60, 5]]], ['Leg_Extensions', [[30, 12]]]])
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^하체/ }))
    expect(await screen.findByText(/스쿼트에 맞춰 골랐습니다\. 폼롤러 → 가동성 → 활성화 순서로 5~7분 하세요\./)).toBeInTheDocument()
    const names = screen.getAllByRole('button', { name: / 완료$/ }).map(b => b.getAttribute('aria-label')!.replace(/ 완료$/, ''))
    expect(names).toEqual(['대퇴사두 폼롤러', '장경인대 폼롤러', '종아리 폼롤러', '무릎 벽 대기 (발목)', '고블릿 스쿼트 버티기', '90/90 고관절 전환', '데드버그'])
    expect(screen.getByRole('button', { name: /^무릎 벽 대기 \(발목\).*가동성.*좌우 각 10회$/ })).toBeInTheDocument()
  })

  test('횟수 동작은 설명과 횟수가 뜨고, 했어요를 누르면 체크된다', async () => {
    await seedFinished('2026-11-25', [['Barbell_Bench_Press_-_Medium_Grip', [[60, 5]]]])
    renderAt(<WorkoutPage />, '/workout')
    await userEvent.click(await screen.findByRole('button', { name: /^가슴/ }))
    await userEvent.click(await screen.findByRole('button', { name: /^오픈북 흉추 회전.*좌우 각 8회$/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/위쪽 팔을 책 펴듯/)).toBeInTheDocument()
    expect(within(dialog).getByText('좌우 각 8회')).toBeInTheDocument()
    expect(within(dialog).queryByRole('timer')).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: '했어요' }))
    await waitFor(async () => expect((await getActiveSession())?.stretchPre).toEqual(['Open_Book']))
  })
})
