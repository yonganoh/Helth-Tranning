# 운동 기록

혼자 쓰는 안드로이드용 운동 기록 웹앱. 달력에서 부위별 운동을 보고, 세트·무게·쉬는 시간을 기록한다. 기록은 폰 안에만 저장된다.

## 개발

```bash
npm install
npm run dev        # 개발 서버
npm test -- --run  # 테스트
npm run build      # 배포용 빌드 (dist)
```

`main`에 올리면 GitHub Actions가 테스트 후 GitHub Pages로 배포한다.

## 쓰는 오픈소스

| 용도 | 저장소 | 라이선스 |
|---|---|---|
| 종목 데이터 | yuhonas/free-exercise-db | Unlicense |
| 음식 영양 데이터 | 식품의약품안전처 전국통합식품영양성분정보 표준데이터 (공공데이터포털, 포털 이용정책에 따름) | 출처 표시 |
| 인체 그림 | giavinh79/react-body-highlighter | MIT |
| UI 부품 | shadcn-ui/ui, radix-ui/primitives | MIT |
| 아래에서 올라오는 창 | emilkowalski/vaul | MIT |
| 달력 | gpbl/react-day-picker | MIT |
| 아이콘 | lucide-icons/lucide | ISC |
| 폰 안 저장 | dexie/Dexie.js | Apache-2.0 |
| 빌드·테스트 | vitejs/vite, vitest-dev/vitest | MIT |

설계와 계획은 `docs/superpowers/`에 있다.

## 음식 데이터 새로 받기

```bash
python3 scripts/fetch-foods.py 15100070 food.json   # 음식
python3 scripts/fetch-foods.py 15100065 raw.json    # 원재료성식품
python3 scripts/fetch-foods.py 15100066 proc.json   # 가공식품 (포털이 한 번에 5만 건까지만 줌)
node scripts/build-foods.mjs food.json raw.json proc.json
```

`public/foods.json`과 `src/data/foodVersion.ts`가 바뀌고, 앱은 다음에 식단 탭을 열 때 새 파일을 받는다.
