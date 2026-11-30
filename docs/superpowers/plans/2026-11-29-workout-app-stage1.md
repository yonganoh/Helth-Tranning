# 운동 기록 앱 1단계(기록 흐름) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 폰 안 저장만으로 달력 → 부위 선택 → 종목 → 세트 기록 → 휴식 타이머 → 저장 → 달력 표시까지 되는 웹앱을 GitHub Pages에 올린다.

**Architecture:** 서버 없는 단일 페이지 앱. 순수 함수(`src/domain`)가 계산을 맡고, Dexie 저장소(`src/db`)가 IndexedDB를 감싸며, 화면(`src/features`)은 둘만 호출한다. 데이터 구조는 2~5단계(스트레칭, 유산소, 통계, 백업)를 고치지 않고 받을 수 있게 처음부터 4가지 기록 방식을 담는다.

**Tech Stack:** Vite, React, TypeScript, Tailwind CSS, shadcn/ui, react-router(HashRouter), Dexie, react-day-picker, vaul, lucide-react, react-body-highlighter, Vitest, Testing Library, fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-11-29-workout-app-design.md` (원본: https://claude.ai/artifact/Xi3bN5bYkfiyEbuZNHHnRq, Task 1에서 저장소로 옮긴다)

**이 계획의 범위:** 설계 문서 "제작 순서" 1단계. 스트레칭·유산소·맨몸 시간 기록(2단계), 통계·신체(3단계), 파일 백업·설치·오프라인(4단계), 드라이브 백업(5단계)은 단계마다 별도 계획으로 쓴다.

## Global Constraints

- 안드로이드 폰 한 대에서 한 명이 쓴다. 기준 화면 폭 360~420px, 한 손 조작. 누르는 대상은 최소 44px.
- 서버·회원가입 없음. 운영비 0원. 외부로 나가는 요청은 정적 파일 로드뿐이다.
- 화면 글자는 전부 한국어. 종목 이름은 한글, 검색은 영어 이름으로도 된다.
- 고정값 금지: 쉬는 시간, 종목, 부위 이름·색, 무게 증감 단위는 전부 설정에서 바꾼다.
- 쉬는 시간 기본값 90초. 무게 증감 단위 선택지 1 / 2.5 / 5 (기본 2.5). 처음 하는 종목은 3세트.
- 날짜는 폰의 현지 시간 기준 `YYYY-MM-DD`. 운동의 날짜는 시작한 날이다.
- 한 날짜에 운동 여러 건을 허용한다. 달력은 그날 전체를 합쳐 보여 준다.
- 기존 유료 앱의 이름·화면·그림을 쓰지 않는다. 앱 이름은 미정이므로 `APP_NAME` 상수 하나(`src/app/config.ts`, 임시값 `"운동 기록"`)로만 참조한다.
- 오픈소스는 MIT·Apache-2.0·ISC·Unlicense만 쓴다. AGPL·GPL 코드는 가져오지 않는다.
- 배포는 공개 저장소의 GitHub Pages. Vite `base: './'`, 라우팅은 HashRouter.
- 화면 모양은 시안(https://claude.ai/artifact/AhVC2H7vwd1oCsYsBPyZzd)을 기준으로 한다.

## Review Focus

1. 운동 중 앱을 닫았다 다시 열기 → 진행 중인 운동과 체크한 세트가 그대로 있고, 홈 버튼이 「운동 이어서 하기」다. (Task 4, 8)
2. 휴식 중 다른 앱으로 갔다 돌아오기 → 남은 시간이 실제 흐른 시간만큼 줄어 있다. 틱 횟수로 세지 않는다. (Task 7)
3. 무게·횟수에 빈 값, 음수, 소수, 글자 입력 → 0 미만은 0, 횟수는 1 이상 정수, 화면과 저장값에 `NaN`이 없다. (Task 2, 7)
4. 완료한 세트 없이 운동 끝내기 → 그 운동은 저장하지 않고 달력에 점이 없다. (Task 2, 8)
5. 과거 기록에 있는 종목을 숨기거나 이름을 바꿈 → 과거 날짜 요약은 그대로 보이고 새 이름으로 표시된다. (Task 4, 5)

---

## File Structure

| 파일 | 책임 |
|---|---|
| `src/app/config.ts` | `APP_NAME` |
| `src/app/App.tsx`, `src/app/TabBar.tsx` | 라우트, 하단 탭 4개(달력/운동/통계/신체), 상단 톱니바퀴 |
| `src/domain/types.ts` | 모든 데이터 타입 |
| `src/domain/parts.ts` | 부위 목록, 기본 이름·색, 근육→부위 표 |
| `src/domain/date.ts` | 날짜 키 계산 |
| `src/domain/session.ts` | 세트 초기값, 입력 보정, 날짜 요약, 부위 최근성 |
| `src/domain/rest.ts` | 쉬는 시간 계산 |
| `scripts/build-exercises.mjs`, `scripts/featured.ko.json` | 오픈소스 종목 데이터 → 앱용 JSON |
| `src/data/exercises.json` | 생성된 종목 목록 (커밋한다) |
| `src/db/db.ts` | Dexie 스키마 |
| `src/db/repo.ts` | 종목·운동·설정 읽기 쓰기 |
| `src/features/calendar/*` | 달력 화면, 날짜 요약 |
| `src/features/workout/*` | 부위 선택, 인체 그림, 종목 목록, 기록 화면, 휴식 막대 |
| `src/features/settings/*` | 설정 화면 |
| `src/lib/alarm.ts` | 소리, 진동, 화면 켜짐 유지 |

테스트는 대상 파일 옆 `*.test.ts(x)`에 둔다. 실행: `npm test -- --run`.

---

### Task 1: 프로젝트 뼈대와 배포

**Files:**
- Create: `package.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/app/TabBar.tsx`, `src/app/config.ts`, `src/app/App.test.tsx`, `src/test/setup.ts`, `.github/workflows/deploy.yml`, `README.md`, `docs/superpowers/specs/2026-11-29-workout-app-design.md`, `docs/superpowers/plans/2026-11-29-workout-app-stage1.md`

**Interfaces:**
- Produces: 라우트 `#/`(달력), `#/workout`, `#/stats`, `#/body`, `#/settings`. `export const APP_NAME: string`.

- [ ] **Step 1:** `npm create vite@latest . -- --template react-ts`로 만들고 Tailwind, shadcn/ui(`button`, `input`, `switch`, `dialog`, `drawer`, `toggle-group`), react-router, Vitest, Testing Library, fake-indexeddb, jsdom을 설치한다. `vite.config.ts`에 `base: './'`과 Vitest(`environment: 'jsdom'`, `setupFiles: 'src/test/setup.ts'`)를 넣는다. `src/test/setup.ts`는 `fake-indexeddb/auto`와 `@testing-library/jest-dom`을 불러온다.
- [ ] **Step 2: 실패하는 테스트 작성** (`src/app/App.test.tsx`)

```tsx
test('하단 탭 4개와 설정 버튼이 보인다', () => {
  render(<App />)
  for (const name of ['달력', '운동', '통계', '신체'])
    expect(screen.getByRole('link', { name })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '설정' })).toBeInTheDocument()
})
test('통계 탭은 준비 중 안내를 보여 준다', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('link', { name: '통계' }))
  expect(screen.getByText('다음 단계에서 추가됩니다')).toBeInTheDocument()
})
```

- [ ] **Step 3:** `npm test -- --run` → FAIL 확인.
- [ ] **Step 4:** `App.tsx`(HashRouter, 각 라우트는 빈 페이지 컴포넌트), `TabBar.tsx` 구현. 통계·신체 페이지는 「다음 단계에서 추가됩니다」 한 줄. 밝은·어두운 테마 색 토큰은 시안의 값을 Tailwind 테마 변수로 옮긴다.
- [ ] **Step 5:** `npm test -- --run` → PASS, `npm run build` → 오류 없음.
- [ ] **Step 6:** `.github/workflows/deploy.yml`: `main`에 push하면 `npm ci && npm test -- --run && npm run build` 후 `actions/upload-pages-artifact`(`dist`)와 `actions/deploy-pages`로 배포.
- [ ] **Step 7:** 설계 문서와 이 계획을 `docs/superpowers/`에 저장한다. `README.md`에 쓰는 오픈소스와 라이선스를 적는다.
- [ ] **Step 8:** Commit `chore: scaffold app shell and pages deploy`

---

### Task 2: 데이터 타입과 계산 함수

**Files:**
- Create: `src/domain/types.ts`, `src/domain/parts.ts`, `src/domain/date.ts`, `src/domain/session.ts`, `src/domain/session.test.ts`, `src/domain/date.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
export type PartId = 'chest' | 'back' | 'shoulder' | 'arm' | 'core' | 'leg' | 'cardio'
export type RecordMode = 'weight_reps' | 'reps' | 'time' | 'time_distance'
export interface Exercise {
  id: string; name: string; nameEn: string | null
  part: PartId; mode: RecordMode
  restSec: number | null      // null이면 설정의 기본값
  featured: boolean; favorite: boolean; hidden: boolean; custom: boolean
  lastUsedAt: number | null
}
export interface SetEntry { weight: number | null; reps: number | null; sec: number | null; km: number | null; done: boolean }
export interface SessionItem { exerciseId: string; sets: SetEntry[]; memo: string }
export interface Session {
  id: string; date: string            // YYYY-MM-DD, 시작한 날
  startedAt: number; endedAt: number | null   // null이면 진행 중
  items: SessionItem[]; memo: string
  stretchPre: string[]; stretchPost: string[] // 2단계에서 채운다
}
export interface Settings {
  restDefaultSec: number; weightStep: 1 | 2.5 | 5; unit: 'kg' | 'lb'
  sound: boolean; vibrate: boolean
  theme: 'system' | 'light' | 'dark'; weekStart: 0 | 1
  partNames: Record<PartId, string>; partColors: Record<PartId, string>
}
export interface DaySummary {
  parts: PartId[]; minutes: number
  lines: { exerciseId: string; name: string; text: string }[]
}
// parts.ts
export const PART_IDS: PartId[]
export const DEFAULT_SETTINGS: Settings   // restDefaultSec 90, weightStep 2.5, unit 'kg', sound/vibrate true, theme 'system', weekStart 1
export const MUSCLE_TO_PART: Record<string, PartId>
// date.ts
export function dateKey(ts: number): string
export function daysBetween(fromKey: string, toKey: string): number
// session.ts
export function initialSets(ex: Exercise, last: SessionItem | undefined): SetEntry[]
export function clampWeight(v: unknown): number
export function clampReps(v: unknown): number
export function stepWeight(current: number, dir: 1 | -1, step: number): number
export function completedItems(s: Session): SessionItem[]
export function summarizeDay(sessions: Session[], exercises: Map<string, Exercise>): DaySummary
export function partRecency(sessions: Session[], exercises: Map<string, Exercise>, todayKey: string): Record<PartId, number | null>
```

`MUSCLE_TO_PART`: chest→chest / lats, middle back, lower back, traps→back / shoulders, neck→shoulder / biceps, triceps, forearms→arm / abdominals→core / quadriceps, hamstrings, calves, glutes, abductors, adductors→leg.

기본 부위 이름: 가슴, 등, 어깨, 팔, 코어, 하체, 유산소. 기본 색은 시안의 `--p-*` 값, 유산소는 `#d6409f`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// date.test.ts
test('dateKey는 현지 날짜를 쓴다', () => {
  expect(dateKey(new Date(2026, 10, 28, 23, 59).getTime())).toBe('2026-11-28')
  expect(dateKey(new Date(2026, 10, 29, 0, 1).getTime())).toBe('2026-11-29')
})
test('daysBetween', () => expect(daysBetween('2026-11-25', '2026-11-28')).toBe(3))

// session.test.ts
const bench: Exercise = { id: 'bench', name: '벤치프레스', nameEn: 'Bench Press', part: 'chest', mode: 'weight_reps', restSec: null, featured: true, favorite: false, hidden: false, custom: false, lastUsedAt: null }
const set = (weight: number, reps: number, done: boolean): SetEntry => ({ weight, reps, sec: null, km: null, done })

test('처음 하는 종목은 3세트, 완료 표시 없음', () => {
  const sets = initialSets(bench, undefined)
  expect(sets).toHaveLength(3)
  expect(sets.every(s => !s.done && s.weight === 0 && s.reps === 10)).toBe(true)
})
test('지난번 세트 수·무게·횟수를 그대로 깔고 완료는 지운다', () => {
  const last = { exerciseId: 'bench', memo: '', sets: [set(60, 10, true), set(62.5, 8, true), set(62.5, 6, false), set(60, 8, true)] }
  const sets = initialSets(bench, last)
  expect(sets.map(s => [s.weight, s.reps, s.done])).toEqual([[60, 10, false], [62.5, 8, false], [60, 8, false]])
})
test('입력 보정', () => {
  expect(clampWeight('')).toBe(0); expect(clampWeight(-5)).toBe(0)
  expect(clampWeight('62.5')).toBe(62.5); expect(clampWeight('abc')).toBe(0)
  expect(clampReps(0)).toBe(1); expect(clampReps('7.9')).toBe(7); expect(clampReps('x')).toBe(1)
})
test('stepWeight는 0 아래로 가지 않고 소수 오차가 없다', () => {
  expect(stepWeight(2.5, -1, 5)).toBe(0)
  expect(stepWeight(60, 1, 2.5)).toBe(62.5)
  expect(stepWeight(0.1 + 0.2, 1, 1)).toBe(1.3)
})
test('완료 세트가 없는 종목은 요약에서 빠진다', () => {
  const s: Session = { id: 's', date: '2026-11-28', startedAt: 0, endedAt: 52 * 60000, memo: '', stretchPre: [], stretchPost: [],
    items: [{ exerciseId: 'bench', memo: '', sets: [set(60, 10, true), set(62.5, 8, true), set(60, 8, false)] },
            { exerciseId: 'row', memo: '', sets: [set(50, 10, false)] }] }
  const d = summarizeDay([s], new Map([['bench', bench]]))
  expect(d.parts).toEqual(['chest']); expect(d.minutes).toBe(52)
  expect(d.lines).toEqual([{ exerciseId: 'bench', name: '벤치프레스', text: '2세트 · 최고 62.5kg × 8' }])
})
test('같은 날 두 건은 합친다', () => { /* 부위는 중복 없이 합치고 minutes는 더한다 */ })
test('partRecency: 한 적 없으면 null, 오늘 했으면 0', () => { /* 3일 전 가슴 → chest 3, leg null */ })
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. `initialSets`는 지난번 **완료한** 세트만 복사한다. `text` 형식: `weight_reps`는 `N세트 · 최고 Wkg × R`(최고 무게 세트 기준), `reps`는 `N세트 · 최고 R회`. `summarizeDay`는 `endedAt`이 있는 운동만 센다. 종목이 `exercises`에 없으면 이름을 `삭제된 종목`으로 쓴다.
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: domain types and session calculations`

---

### Task 3: 종목 데이터 만들기

**Files:**
- Create: `scripts/build-exercises.mjs`, `scripts/featured.ko.json`, `src/data/exercises.json`, `src/data/exercises.test.ts`

**Interfaces:**
- Consumes: `MUSCLE_TO_PART`, `Exercise`
- Produces: `src/data/exercises.json` — `Exercise[]`에서 `lastUsedAt`을 뺀 형태. `id`는 원본 데이터의 `id`.

- [ ] **Step 1:** `scripts/featured.ko.json`을 쓴다. 형식 `{ "<원본 id>": "<한글 이름>" }`. 부위 6개마다 헬스장에서 흔한 종목 8개 이상(벤치프레스, 스쿼트, 데드리프트, 랫풀다운, 오버헤드프레스, 바벨컬, 레그프레스 등)을 넣는다. 원본은 `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json`.
- [ ] **Step 2: 실패하는 테스트 작성**

```ts
import list from './exercises.json'
test('스트레칭과 유산소 분류는 1단계 목록에 없다', () => expect(list.every(e => e.part !== 'cardio')).toBe(true))
test('모든 종목은 6개 부위 중 하나다', () => expect(list.every(e => ['chest','back','shoulder','arm','core','leg'].includes(e.part))).toBe(true))
test('부위마다 자주 쓰는 종목이 8개 이상이고 한글 이름이다', () => {
  for (const p of ['chest','back','shoulder','arm','core','leg']) {
    const f = list.filter(e => e.part === p && e.featured)
    expect(f.length).toBeGreaterThanOrEqual(8)
    expect(f.every(e => /[가-힣]/.test(e.name))).toBe(true)
  }
})
test('맨몸 종목은 횟수만 기록한다', () => expect(list.find(e => e.id === 'Pullups')?.mode).toBe('reps'))
test('id는 중복이 없다', () => expect(new Set(list.map(e => e.id)).size).toBe(list.length))
```

- [ ] **Step 3:** `npm test -- --run` → FAIL.
- [ ] **Step 4:** `scripts/build-exercises.mjs` 구현 후 `node scripts/build-exercises.mjs`로 JSON 생성. 규칙: `category`가 `stretching`·`cardio`인 것은 뺀다. `part`는 `primaryMuscles[0]`을 `MUSCLE_TO_PART`로 바꾼다. `mode`는 `equipment === 'body only'`면 `reps`, 아니면 `weight_reps`. `featured.ko.json`에 있으면 `featured: true`에 한글 이름, 없으면 `name`은 영어 이름 그대로. `featured.ko.json`의 id가 원본에 없으면 스크립트가 오류로 끝난다.
- [ ] **Step 5:** `npm test -- --run` → PASS.
- [ ] **Step 6:** Commit `feat: exercise list built from open dataset`

---

### Task 4: 폰 안 저장

**Files:**
- Create: `src/db/db.ts`, `src/db/repo.ts`, `src/db/repo.test.ts`

**Interfaces:**
- Consumes: Task 2 타입, `src/data/exercises.json`
- Produces:

```ts
export async function ensureSeeded(): Promise<void>               // 종목이 비어 있을 때만 exercises.json을 넣는다
export async function listExercises(part: PartId): Promise<Exercise[]>   // hidden 제외. 정렬: 즐겨찾기 → lastUsedAt 최근순 → featured → 이름
export async function searchExercises(q: string): Promise<Exercise[]>    // name, nameEn 부분 일치, hidden 제외
export async function allExercisesMap(): Promise<Map<string, Exercise>>  // hidden 포함
export async function addExercise(input: { name: string; part: PartId; mode: RecordMode }): Promise<Exercise>
export async function updateExercise(id: string, patch: Partial<Exercise>): Promise<void>
export async function getActiveSession(): Promise<Session | undefined>
export async function startSession(now: number): Promise<Session>        // 진행 중인 것이 있으면 그것을 돌려준다
export async function addItem(sessionId: string, exerciseId: string): Promise<Session>  // initialSets + lastUsedAt 갱신
export async function saveSession(s: Session): Promise<void>
export async function finishSession(id: string, now: number): Promise<'saved' | 'discarded'>
export async function deleteSession(id: string): Promise<void>
export async function sessionsOn(date: string): Promise<Session[]>
export async function sessionsBetween(fromKey: string, toKey: string): Promise<Session[]>  // 끝난 것만
export async function lastItemFor(exerciseId: string): Promise<SessionItem | undefined>    // 끝난 운동 중 가장 최근
export async function getSettings(): Promise<Settings>
export async function updateSettings(patch: Partial<Settings>): Promise<Settings>
```

Dexie 테이블: `exercises` (`id, part, lastUsedAt`), `sessions` (`id, date, endedAt`), `kv` (`key`). 설정은 `kv`의 `settings` 한 건.

- [ ] **Step 1: 실패하는 테스트 작성** (각 테스트 전에 DB를 지운다)

```ts
test('진행 중인 운동은 다시 열어도 남아 있다', async () => {
  const s = await startSession(T0); await addItem(s.id, 'Barbell_Bench_Press_-_Medium_Grip')
  expect((await getActiveSession())?.items).toHaveLength(1)
  expect((await startSession(T0 + 1000)).id).toBe(s.id)
})
test('자정을 넘겨 끝내도 날짜는 시작한 날이다', async () => {
  const s = await startSession(new Date(2026, 10, 28, 23, 30).getTime())
  /* 세트 하나 완료 표시 후 */ await finishSession(s.id, new Date(2026, 10, 29, 0, 20).getTime())
  expect(await sessionsOn('2026-11-28')).toHaveLength(1); expect(await sessionsOn('2026-11-29')).toHaveLength(0)
})
test('완료 세트가 없으면 끝낼 때 버린다', async () => {
  const s = await startSession(T0); await addItem(s.id, BENCH)
  expect(await finishSession(s.id, T0 + 60000)).toBe('discarded'); expect(await sessionsOn(dateKey(T0))).toHaveLength(0)
})
test('다음에 같은 종목을 고르면 지난번 값이 깔린다', async () => { /* 60×10 두 세트 완료 → 끝냄 → 새 운동 addItem → sets 2개, 60×10, done false */ })
test('숨긴 종목은 목록에 없지만 지도에는 있다', async () => { /* updateExercise(BENCH,{hidden:true}) → listExercises에 없음, allExercisesMap에 있음 */ })
test('방금 쓴 종목이 목록 맨 위로 온다', async () => { /* addItem 후 listExercises('chest')[0].id === BENCH */ })
test('설정 기본값과 부분 수정', async () => {
  expect((await getSettings()).restDefaultSec).toBe(90)
  expect((await updateSettings({ restDefaultSec: 120 })).weightStep).toBe(2.5)
})
test('ensureSeeded를 두 번 불러도 종목이 늘지 않는다', async () => {})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. `finishSession`은 `completedItems`가 비면 지우고 `'discarded'`, 아니면 완료 세트가 없는 종목을 뺀 뒤 `endedAt`을 넣어 저장한다. `id`는 `crypto.randomUUID()`.
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: local storage with dexie`

---

### Task 5: 달력 화면

**Files:**
- Create: `src/features/calendar/CalendarPage.tsx`, `src/features/calendar/DaySummaryCard.tsx`, `src/features/calendar/CalendarPage.test.tsx`
- Modify: `src/app/App.tsx`

**Interfaces:**
- Consumes: `sessionsBetween`, `sessionsOn`, `getActiveSession`, `allExercisesMap`, `getSettings`, `summarizeDay`
- Produces: `<CalendarPage />`. 날짜 버튼의 접근성 이름은 `11월 28일`, 점은 `data-part="<PartId>"`.

- [ ] **Step 1: 실패하는 테스트 작성** (DB에 11/27 하체, 11/25 등·코어 운동을 넣고 오늘을 2026-11-28로 고정)

```tsx
test('운동한 날에 부위 점이 찍힌다', async () => {
  render(<CalendarPage />)
  const day = await screen.findByRole('button', { name: '11월 25일' })
  expect(day.querySelectorAll('[data-part]')).toHaveLength(2)
})
test('날짜를 누르면 요약이 뜬다', async () => {
  render(<CalendarPage />)
  await userEvent.click(await screen.findByRole('button', { name: '11월 27일' }))
  expect(screen.getByText('스쿼트')).toBeInTheDocument()
  expect(screen.getByText(/최고 80kg × 8/)).toBeInTheDocument()
})
test('기록 없는 날은 안내 문구를 보여 준다', async () => { /* 11월 26일 → '기록이 없는 날입니다.' */ })
test('진행 중인 운동이 있으면 버튼이 바뀐다', async () => {
  await startSession(Date.now()); render(<CalendarPage />)
  expect(await screen.findByRole('link', { name: '운동 이어서 하기' })).toBeInTheDocument()
})
test('숨긴 종목도 과거 요약에는 이름이 보인다', async () => {})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. react-day-picker로 월 달력을 그리고 날짜 칸 내용을 직접 그린다. 한 주 시작은 `settings.weekStart`. 점은 부위 색(`settings.partColors`), 한 칸에 최대 4개. 월을 넘기면 그 달 운동을 다시 읽는다. 요약 카드에는 「이 날 기록 추가」와 운동별 「수정」 「삭제」가 있고(Task 8에서 연결), 삭제는 화면 안 확인 창을 거친다. 아래 큰 버튼은 `#/workout`으로 간다.
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: calendar home`

---

### Task 6: 부위 선택과 종목 목록

**Files:**
- Create: `src/features/workout/WorkoutPage.tsx`, `src/features/workout/PartPicker.tsx`, `src/features/workout/BodyMap.tsx`, `src/features/workout/ExerciseSheet.tsx`, `src/features/workout/PartPicker.test.tsx`

**Interfaces:**
- Consumes: `partRecency`, `listExercises`, `searchExercises`, `startSession`, `addItem`, `lastItemFor`
- Produces: `<PartPicker onPick={(part: PartId) => void} />`, `<ExerciseSheet part={PartId} open onPick={(exerciseId: string) => void} />`, `<BodyMap recency={Record<PartId, number | null>} colors={Record<PartId, string>} onPick={(part: PartId) => void} />`

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
test('부위 버튼 6개가 최근 한 날과 함께 보인다', async () => {
  render(<PartPicker onPick={() => {}} />)   // DB: 3일 전 등
  expect(await screen.findByRole('button', { name: /등.*3일 전/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /가슴.*기록 없음/ })).toBeInTheDocument()
})
test('부위를 누르면 그 부위 종목이 지난 기록과 함께 뜬다', async () => {
  /* 가슴 → '벤치프레스', '지난번 60kg × 10' */
})
test('검색은 영어 이름으로도 찾는다', async () => { /* 'bench' 입력 → '벤치프레스' */ })
test('종목을 고르면 운동이 시작되고 기록 화면으로 간다', async () => {
  /* onPick 후 getActiveSession().items[0].exerciseId === BENCH */
})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. `BodyMap`은 `react-body-highlighter`의 앞·뒤 모델을 감싼다. 패키지가 주는 근육 이름을 설치된 타입 정의에서 확인해 부위로 바꾸는 표를 `BodyMap.tsx` 안에 둔다(가슴 / 등·승모·허리 / 어깨·목 / 이두·삼두·전완 / 복근·옆구리 / 허벅지·종아리·엉덩이). 색 진하기는 0~2일 진하게, 3~6일 중간, 그 밖 연하게. 그림 아래 부위 버튼 6개를 둔다(「유산소」 버튼은 2단계). `ExerciseSheet`는 vaul 창이며 위에 검색 칸, 아래에 `listExercises(part)` 결과를 보여 준다. 검색어가 있으면 `searchExercises`를 쓴다.
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: part picker and exercise list`

---

### Task 7: 기록 화면과 휴식 타이머

**Files:**
- Create: `src/domain/rest.ts`, `src/domain/rest.test.ts`, `src/features/workout/LogView.tsx`, `src/features/workout/SetRow.tsx`, `src/features/workout/RestBar.tsx`, `src/features/workout/useRestTimer.ts`, `src/lib/alarm.ts`, `src/features/workout/LogView.test.tsx`

**Interfaces:**
- Consumes: `saveSession`, `updateExercise`, `getSettings`, `clampWeight`, `clampReps`, `stepWeight`
- Produces:

```ts
// rest.ts
export function effectiveRest(ex: Exercise, s: Settings): number      // ex.restSec ?? s.restDefaultSec
export function remainingSec(endAt: number, now: number): number      // 올림, 0 미만은 0
export function formatClock(sec: number): string                      // 90 → '1:30'
// useRestTimer.ts
export function useRestTimer(onDone: () => void): {
  endAt: number | null; remaining: number; done: boolean
  start(sec: number): void; add(deltaSec: number): void; stop(): void
}
// alarm.ts
export function playBeep(): void
export function vibrate(): void
export async function keepAwake(on: boolean): Promise<void>
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// rest.test.ts
test('종목 값이 없으면 기본값을 쓴다', () => { expect(effectiveRest({ ...bench, restSec: null }, { ...DEFAULT_SETTINGS })).toBe(90); expect(effectiveRest({ ...bench, restSec: 120 }, DEFAULT_SETTINGS)).toBe(120) })
test('remainingSec', () => { expect(remainingSec(10_000, 9_100)).toBe(1); expect(remainingSec(10_000, 12_000)).toBe(0) })
test('formatClock', () => { expect(formatClock(90)).toBe('1:30'); expect(formatClock(5)).toBe('0:05') })
```

```tsx
// LogView.test.tsx (vi.useFakeTimers, alarm 모듈은 mock)
test('세트를 체크하면 휴식이 시작된다', async () => { /* 1세트 완료 → '휴식 중', '1:30' */ })
test('다른 앱에 다녀와도 남은 시간이 맞다', async () => {
  /* 체크 → vi.setSystemTime(+60초) → visibilitychange 발생 → '0:30' */
})
test('시간이 다 되면 소리와 진동이 한 번 울린다', async () => { /* +90초 → playBeep 1회, vibrate 1회, '휴식 끝' */ })
test('소리를 끈 설정이면 울리지 않는다', async () => {})
test('+10초, -10초, 건너뛰기', async () => {})
test('체크를 풀면 휴식이 멈춘다', async () => {})
test('무게 +는 설정 단위만큼 오른다', async () => { /* weightStep 5 → 60 → 65 */ })
test('무게 칸에 직접 입력하고 빈 값이면 0이 된다', async () => {})
test('세트 추가는 마지막 세트 값을 복사한다', async () => {})
test('종목 쉬는 시간을 바꾸면 그 종목에 저장된다', async () => { /* +10 → updateExercise(id,{restSec:100}) */ })
test('바뀐 값은 바로 저장되어 다시 열어도 남는다', async () => {})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. `useRestTimer`는 끝나는 시각(`endAt`)만 기억하고, 250ms 간격과 `visibilitychange`에서 `remainingSec(endAt, Date.now())`를 다시 계산한다. `endAt`은 `sessionStorage`에도 두어 새로 고쳐도 이어진다. `onDone`은 한 번만 부른다. `playBeep`은 Web Audio로 880Hz 0.2초 3번, `vibrate`는 `navigator.vibrate([200,100,200])`, `keepAwake`는 Screen Wake Lock을 요청하고 실패는 무시한다. `LogView`는 열릴 때 `keepAwake(true)`, 닫힐 때 `keepAwake(false)`. 값이 바뀔 때마다 `saveSession`. `weight_reps`는 무게·횟수 두 칸, `reps`는 횟수 한 칸을 보여 준다. 종목 메모 한 줄 칸을 카드 아래에 둔다.
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: set logging with rest timer`

---

### Task 8: 운동 끝내기, 이어 하기, 지난 날짜 수정

**Files:**
- Modify: `src/features/workout/WorkoutPage.tsx`, `src/features/calendar/DaySummaryCard.tsx`, `src/features/calendar/CalendarPage.tsx`
- Create: `src/features/workout/WorkoutPage.test.tsx`

**Interfaces:**
- Consumes: Task 4 저장 함수 전부, `<PartPicker>`, `<ExerciseSheet>`, `<LogView>`
- Produces: 라우트 `#/workout`(진행 중이거나 새 운동), `#/workout?date=YYYY-MM-DD`(지난 날짜에 새 운동), `#/workout?edit=<sessionId>`(끝난 운동 수정)

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
test('전체 흐름: 부위 → 종목 → 세트 체크 → 끝내기 → 달력에 점', async () => {})
test('「다음 종목」은 부위 선택으로 돌아가고 한 종목은 아래에 남는다', async () => {})
test('완료 세트 없이 끝내면 저장하지 않고 안내한다', async () => { /* '완료한 세트가 없어 저장하지 않았습니다.' */ })
test('어제 시작해 끝내지 않은 운동이 있으면 저장할지 묻는다', async () => {
  /* startedAt 어제, 세트 1개 완료 → 화면에 '어제 운동을 저장할까요?' → [저장] → sessionsOn(어제) 1건 */
})
test('지난 날짜에 기록을 추가하면 그 날짜에 저장된다', async () => { /* ?date=2026-11-20 → date === '2026-11-20' */ })
test('끝난 운동을 수정하면 날짜와 시작 시각은 그대로다', async () => {})
test('운동 전체 메모가 저장된다', async () => {})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. `?date=`로 만든 운동은 `startedAt`·`endedAt`을 그 날짜 정오로 넣고 운동 시간을 0분으로 둔다(요약에서 0분이면 운동 시간 줄을 숨긴다). 수정 모드에서는 휴식 타이머를 띄우지 않는다. 끝내기 화면에 운동 전체 메모 칸을 둔다(2단계에서 마무리 스트레칭이 이 화면에 들어온다).
- [ ] **Step 4:** `npm test -- --run` → PASS.
- [ ] **Step 5:** Commit `feat: finish, resume and edit workouts`

---

### Task 9: 설정

**Files:**
- Create: `src/features/settings/SettingsPage.tsx`, `src/features/settings/ExerciseManager.tsx`, `src/features/settings/SettingsPage.test.tsx`
- Modify: `src/app/App.tsx`(테마 적용)

**Interfaces:**
- Consumes: `getSettings`, `updateSettings`, `listExercises`, `searchExercises`, `addExercise`, `updateExercise`

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
test('기본 쉬는 시간을 바꾸면 저장되고 10초 아래로 내려가지 않는다', async () => {})
test('무게 증감 단위 1 / 2.5 / 5 중 고른다', async () => {})
test('소리와 진동을 따로 끈다', async () => {})
test('종목을 추가하면 그 부위 목록에 나온다', async () => { /* '케이블 크로스오버', 가슴, 무게×횟수 */ })
test('이름이 빈 종목은 추가되지 않고 이유를 알려 준다', async () => { /* '종목 이름을 입력하세요.' */ })
test('종목 이름 수정, 숨김, 즐겨찾기', async () => {})
test('부위 이름과 색을 바꾸면 달력 범례에 반영된다', async () => {})
test('테마와 한 주 시작 요일', async () => {})
```

- [ ] **Step 2:** `npm test -- --run` → FAIL.
- [ ] **Step 3:** 구현. 묶음 순서: 쉬는 시간 / 무게 / 알람 / 종목 / 부위 / 화면. kg·lb 전환, 알람 소리 종류, 스트레칭, 신체 항목, 백업 묶음은 해당 단계 계획에서 추가한다. 색은 `<input type="color">`.
- [ ] **Step 4:** `npm test -- --run` → PASS, `npm run build` → 오류 없음.
- [ ] **Step 5:** 배포된 주소를 안드로이드 크롬 폭(390px)으로 열어 Review Focus 5개를 직접 확인하고 결과를 PR 설명에 적는다.
- [ ] **Step 6:** Commit `feat: settings`
