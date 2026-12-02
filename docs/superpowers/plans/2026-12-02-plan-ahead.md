# 계획 미리 세우기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 오늘 이후 날짜에 운동 계획과 식단 계획을 세우고, 그날 한 번에 기록으로 옮기거나 음식마다 먹음 체크를 하게 한다.

**Architecture:**
- **운동 계획:** Dexie 새 표 `plans`(키는 날짜)에 SessionItem 목록으로 저장한다. 카드 화면(ExerciseCard)은 저장 대상을 함수(`ItemsStore`)로 받게 바꿔서, 운동과 계획이 같은 카드를 쓴다.
- **식단 계획:** 기존 `meals` 표를 그대로 쓰고, MealItem에 `planned?: true`를 단다. 합계·통계·최근 음식은 먹은 음식만 본다.

**Tech Stack:** React 19, TypeScript, Dexie 4 + dexie-react-hooks, react-router HashRouter, Vitest + Testing Library + fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-12-02-plan-ahead-design.md`

## Global Constraints

- 계획은 실제 기록이 아니다. 아래 어디에도 계획이 들어가면 안 된다.
  - lastItemFor, recentItemsFor, summarizeDay, sessionsBetween
  - 달력 운동 점, mealTotals 기반 합계, DietStats
  - recentFoods, rememberAmount
- 계획이 없는 날의 화면과 흐름은 지금과 똑같다. 기존 테스트는 고치지 않고 통과해야 한다. 바뀌는 문구가 있는 테스트만 예외다.
- 폰 폭 360px에서 가로로 넘치지 않는다.
- 화면 글은 한국어로 쓰고, 산출물에 도구 이름을 쓰지 않는다.
- 백업은 예전 파일(계획 없음)도 받는다.

## Review Focus

1. **먹지 않은 계획 음식이 칼로리로 새는 경우:** 「오늘 다시 먹기」나 하루 복사로 오늘에 들어올 때 그렇다. 계획으로 남아야 한다. (Task 4 테스트)
2. **계획을 불러온 뒤 계획을 고치는 경우:** 시작한 운동은 바뀌지 않아야 한다. (Task 3 테스트)
3. **불러온 운동이 완료 세트 없이 버려진 경우:** 불러오기 카드가 다시 떠야 한다. (Task 3 테스트)
4. **계획이 있는 날로 지난 운동을 복사하는 경우:** 묻지 않고 덮어쓰면 안 된다. (Task 5 테스트)
5. **계획만 있는 날:** 운동 통계·추천에 안 잡히고, 달력에는 속이 빈 점만 찍혀야 한다. (Task 1, Task 5 테스트)

---

### Task 1: 운동 계획 저장소

**Files:**
- Modify: `src/domain/types.ts` (Plan 타입), `src/db/db.ts` (version 5 `plans: 'date'`), `src/db/repo.ts`, `src/db/backup.ts`, `src/domain/backup.ts`
- Test: `src/db/plan.test.ts`, `src/domain/backup.test.ts`

**Interfaces:**
- Produces:
  - `interface Plan { date: string; items: SessionItem[] }` (세트의 done은 항상 false)
  - `getPlan(date): Promise<Plan | undefined>`
  - `plansBetween(from, to): Promise<Plan[]>` (항목이 없는 계획은 빼고 돌려준다)
  - `updatePlan(date, change: (p: Plan) => Plan): Promise<void>`
    - 트랜잭션 안에서 처리하고, 없으면 `{date, items: []}`에서 시작한다.
    - 결과의 items가 비면 지운다.
  - `addPlanItem(date, exerciseId): Promise<Plan>`
    - 세트는 `initialSets(ex, lastItemFor)`로 깐다.
    - 계획에 메인이 없고 canBeMain이면 `main: true, method: methodFor(ex)`를 단다.
  - `copySessionToPlan(sessionId, date, how: 'replace' | 'append'): Promise<void>`
    - workingItems가 아니라 완료한 세트를 쓰고, 워밍업도 넣는다.
    - done은 false로, auto는 지운다. 메인과 운동법은 그대로 둔다.
  - `deletePlan(date): Promise<void>`
- 백업: `BackupFile.data.plans?: Plan[]`.
  - normalizeBackup은 세트를 세션과 같은 규칙으로 다듬는다.
  - importBackup은 plans 표를 비우고 넣는다.

- [ ] **Step 1: 실패하는 테스트**
  - `addPlanItem`: 지난번 값이 깔리고, 첫 근력 종목이 메인이 된다.
  - `updatePlan`으로 마지막 종목을 빼면 `getPlan`이 undefined다.
  - `copySessionToPlan`:
    - 'append'는 뒤에 더한다.
    - 'replace'는 바꾼다.
    - 세트가 done=false이고 kind를 유지한다.
  - **계획만 있는 경우:** `lastItemFor(BENCH)`는 undefined이고, `sessionsBetween`은 비어 있다.
  - **백업:** plans가 오가고, plans 없는 예전 파일은 `[]`로 받는다.
- [ ] **Step 2:** `npx vitest run src/db/plan.test.ts src/domain/backup.test.ts`가 FAIL이다.
- [ ] **Step 3:** 구현한다. `addItem`의 메인 규칙(canBeMain, methodFor)을 그대로 함께 쓴다.
- [ ] **Step 4:** 위 명령이 PASS이고 `npx tsc -b --noEmit`도 깨끗하다.
- [ ] **Step 5:** 커밋 `feat: store workout plans per date`

### Task 2: 계획 화면 (카드 재사용)

**Files:**
- Create: `src/features/workout/itemsStore.ts`, `src/features/workout/PlanPage.tsx`
- Modify:
  - `ExerciseCard.tsx`: `session`, `editing` props를 `store: ItemsStore`, `mode: 'live' | 'edit' | 'plan'`로 바꾼다.
  - `MainPanel.tsx`: `sessionId`를 `store`로 바꾼다.
  - `WorkoutPage.tsx`: `?plan=` 분기를 넣고, 부위 고르기 화면에 「내일 계획 세우기」 버튼을 둔다.
  - `src/db/repo.ts`: `setMainIn(items, index, exercises)` 순수 함수를 분리한다.
- Test: `src/features/workout/PlanPage.test.tsx`

**Interfaces:**
- Consumes: Task 1 `getPlan`, `updatePlan`, `addPlanItem`.
- Produces:
  - `interface ItemsStore { key: string; items: SessionItem[]; update(change: (items: SessionItem[]) => SessionItem[]): Promise<void>; read(): Promise<SessionItem[]> }`
    - key는 세션 id 또는 `plan:<date>`다.
  - `sessionStore(s: Session): ItemsStore`, `planStore(date, items): ItemsStore`
- **plan 모드 카드에서 빼는 것:**
  - 완료 칸, 스톱워치 칸, 휴식 타이머
  - 「추천대로 채우기」 외의 완료 관련 문구, 메모 칸
  - SetHeader의 '완료'·'재기' 열
- **plan 모드 카드에 남기는 것:** 종류, 무게, 횟수, 휴식, 시간·거리 칸과 메뉴(메인 지정, 위로, 아래로, 삭제)
- **PlanPage** (`/workout?plan=YYYY-MM-DD`):
  - 제목은 "12월 3일 (목) 운동 계획"이다.
  - 카드 목록 → 「+ 종목」(PartPicker → ExerciseSheet, 준비 스트레칭 없음) → 「계획 지우기」(확인 창) 순서로 놓는다.
  - 날짜가 오늘보다 이전이면 「이 날 기록으로 옮기기」를 둔다(Task 3의 함수 사용).
  - 「내일 계획 세우기」 버튼은 `/workout?plan=<내일>`로 간다.

- [ ] **Step 1: 실패하는 테스트**
  - 계획 화면에서 가슴 → 벤치프레스를 고르면 카드가 생기고 `getPlan`에 저장된다.
  - '1세트 완료' 버튼과 '휴식 중'이 없다.
  - 무게를 고치면 계획에 저장된다.
  - 메뉴 「종목 삭제」로 마지막 종목을 지우면 계획이 사라진다.
  - 부위 화면의 「내일 계획 세우기」가 `?plan=<내일>`로 간다.
- [ ] **Step 2:** `npx vitest run src/features/workout`이 새 테스트만 FAIL이다.
- [ ] **Step 3:** 구현한다. 기존 live·edit 카드는 sessionStore로 그대로 돌아야 한다.
- [ ] **Step 4:** `npx vitest run src/features/workout`이 모두 PASS이다.
- [ ] **Step 5:** 커밋 `feat: plan screen reusing exercise cards`

### Task 3: 계획 불러오기

**Files:**
- Modify: `src/db/repo.ts`, `src/features/workout/WorkoutPage.tsx`
- Test: `src/features/workout/LoadPlan.test.tsx`

**Interfaces:**
- Produces:
  - `planItemsLeft(date, sessions: Session[]): Promise<SessionItem[]>`
    - 그날 계획 중 그날 운동들(진행 중 + 끝낸 것)에 같은 exerciseId가 없는 항목을 돌려준다.
  - `loadPlanItems(sessionId, items: SessionItem[]): Promise<void>`
    - 깊은 복사로 세션 뒤에 붙인다.
    - 세션에 메인이 있으면 들어오는 항목의 main을 지운다.
- **WorkoutPage(live)의 「오늘 계획 불러오기」 카드:**
  - 진행 중인 운동이 없거나 비어 있고, 그날 끝낸 운동도 없고, 남은 계획 항목이 있으면 부위 고르기 위에 뜬다.
  - 종목 이름은 「·」로 잇고, 3개를 넘으면 "외 n개"로 줄인다.
  - 누르면 `startSession` → `loadPlanItems`를 하고 카드 목록으로 간다.
- **「계획에서 종목 더하기」 버튼:** 카드 목록에서 남은 항목이 있을 때 보인다. 누르면 체크 목록 창이 뜨고, 고른 것만 더한다.
- **불러온 직후 준비 스트레칭:** 첫 종목의 부위에 준비 스트레칭이 있으면, 지금처럼 그 화면을 먼저 한 번 보인다(`setPrePart`). 건너뛰면 카드 목록으로 간다.
- **PlanPage의 「불러옴」 표시:** 그날 운동에 같은 종목이 있는 계획 카드에는 이름 옆에 「불러옴」 표시를 단다.
- **edit 모드(지난 날짜):** PlanPage의 「이 날 기록으로 옮기기」는 `createSessionOn(date)` → `loadPlanItems` → `/workout?edit=id`로 간다.

- [ ] **Step 1: 실패하는 테스트**
  - 오늘 계획이 있으면 「오늘 계획 불러오기」가 보이고, 누르면 계획 세트가 미완료로 깔린다.
  - 불러온 뒤 계획 무게를 updatePlan으로 바꿔도 세션 무게는 그대로다.
  - 한 종목을 카드에서 지우면 「계획에서 종목 더하기」에 다시 나온다.
  - 완료 세트 없이 끝내 버려지면 다시 열었을 때 불러오기 카드가 또 뜬다.
  - 계획이 없는 날은 불러오기 카드가 없다.
- [ ] **Step 2:** FAIL을 확인한다.
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npx vitest run src/features/workout`이 PASS이다.
- [ ] **Step 5:** 커밋 `feat: load today's plan into the workout`

### Task 4: 식단 계획

**Files:**
- Modify:
  - `src/domain/types.ts` (`MealItem.planned?: true`)
  - `src/domain/food.ts`
  - `src/db/diet.ts`
  - `src/features/diet/DietPage.tsx`, `MealEditDialog.tsx`
  - `src/features/stats/DietStats.tsx`
  - `src/features/calendar/DaySummaryCard.tsx` (식단 줄)
  - `src/domain/backup.ts` (planned 유지)
- Test: `src/domain/food.test.ts`, `src/db/diet.test.ts`, `src/features/diet/DietPlan.test.tsx`

**Interfaces:**
- Produces:
  - `eatenItems(items): MealItem[]`
  - `plannedItems(items): MealItem[]`
  - `copyMealTo(mealId, date, at, todayKey)`
    - 먹지 않은 계획 음식은 계획으로 남긴다.
    - 먹은 음식은 `date > todayKey`이면 계획, 아니면 먹은 것으로 넣는다.
  - `copyDayTo(fromDate, toDate, todayKey)`: 같은 규칙으로 끼니를 모두 복사하고 시각은 그대로 둔다.
  - `markEaten(mealId, index | 'all')`
  - `addMealItem(mealId, item)`: item.planned가 있으면 rememberAmount를 하지 않는다.
  - `recentFoods`: 계획 음식은 뺀다.
- **DietPage:**
  - 「다음 날」 버튼을 막지 않는다.
  - 미래 날짜면 제목 뒤에 " 계획"을 붙이고, 새 음식에 planned를 단다.
  - 계획 음식 줄: 왼쪽에 '먹음' 버튼(aria-label `${이름} 먹음`)을 두고, 줄은 `opacity-60`이다.
  - 끼니에 계획 음식이 있으면 「모두 먹음」을 보인다.
  - 하루 합계와 끼니 kcal은 먹은 음식만 센다. 계획이 있으면 "계획 포함 N kcal" 줄을 더한다.
  - 끼니 버튼 「다른 날로 복사」: 날짜 입력 창을 띄우고, 기본값은 내일이다.
  - 화면 위 ⋮ 「이 날 식단 복사」: 같은 창을 쓴다.
- **DietStats와 달력 요약 식단 줄:** 먹은 음식만 센다. 달력 요약은 계획이 있으면 " · 계획 N개"를 더한다.

- [ ] **Step 1: 실패하는 테스트**
  - 내일로 가서 음식을 넣으면 planned이고, 하루 합계 0kcal과 "계획 포함 …kcal"이 보인다.
  - '… 먹음'을 누르면 합계에 들어간다.
  - 「모두 먹음」은 끼니의 계획 음식을 모두 먹음으로 바꾼다.
  - 계획 음식이 있는 끼니를 「오늘 다시 먹기」로 복사해도 오늘 합계가 늘지 않는다(Review Focus 1).
  - copyDayTo로 내일에 복사하면 모두 planned이다.
  - recentFoods와 lastAmount에 계획 음식이 안 들어간다.
  - DietStats 합계에서 계획 음식은 빠진다.
- [ ] **Step 2:** FAIL을 확인한다.
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npx vitest run`이 PASS이다.
- [ ] **Step 5:** 커밋 `feat: plan meals ahead and check them off`

### Task 5: 달력에서 계획

**Files:**
- Modify: `CalendarPage.tsx`, `AddChooser.tsx`, `DaySummaryCard.tsx`
- Test: `src/features/calendar/CalendarPlan.test.tsx`

**Interfaces:**
- Consumes:
  - Task 1 `plansBetween`, `copySessionToPlan`, `getPlan`
  - Task 4 `plannedItems`
- **CalendarPage:**
  - 선택한 날을 다시 누르면 미래 날짜도 창을 연다.
  - 미래 날짜 창은 제목이 "12월 3일 계획"이고 「운동 계획」(`/workout?plan=d`), 「식단 계획」(`/diet?date=d`) 두 개만 있다.
  - 오늘이나 지난 날 창은 지금 그대로에 「운동 계획」을 더한다.
- **DotDay:**
  - 그 달 plansBetween 날짜와 계획 음식이 있는 날짜에 속이 빈 점(`data-plan`, `border` 원 7px)을 찍는다.
  - 운동 기록 점과 따로 찍는다.
- **DaySummaryCard:**
  - 계획이 있으면 "운동 계획: 벤치프레스 외 2개" 링크를 둔다.
  - 끝낸 운동 블록마다 「계획으로 복사」 버튼을 둔다. 누르면 날짜 창(기본 내일)을 띄운다.
  - 그 날에 계획이 있으면 「바꾸기 / 뒤에 더하기 / 취소」를 묻는다.
  - 미래 날짜 요약의 "아직 오지 않은 날입니다." 아래에도 계획 줄을 보인다.

- [ ] **Step 1: 실패하는 테스트**
  - 내일 날짜를 두 번 누르면 「운동 계획」과 「식단 계획」 링크가 있다.
  - 계획을 저장한 날에 `data-plan` 점이 있고 `data-part` 점은 없다.
  - 「계획으로 복사」를 내일 기본값으로 하면 계획이 생긴다.
  - 이미 계획이 있으면 묻는 창이 뜨고, '뒤에 더하기'로 항목 수가 합쳐진다(Review Focus 4).
- [ ] **Step 2:** FAIL을 확인한다.
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npx vitest run`, `npx tsc -b --noEmit`, `npm run build`가 모두 통과한다.
- [ ] **Step 5:** 커밋 `feat: plan days from the calendar`

### Task 6: 마무리

- [ ] 360px 화면 캡처로 계획 화면, 불러오기 카드, 식단 계획, 달력 점을 확인한다(가로 넘침 없음, 콘솔 오류 없음).
- [ ] 브랜치 전체를 새 검토자에게 맡긴다. Critical·Important를 테스트로 먼저 재현한 뒤 고친다.
- [ ] main에 ff-merge → push → build·deploy 체크가 success인지 확인한다.
