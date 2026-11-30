// 식품의약품안전처 "전국통합식품영양성분정보" 표준데이터(공공데이터포털)를 앱용 음식 파일로 바꾼다.
// 1) 원본 받기: python3 scripts/fetch-foods.py 15100070 food.json   (음식)
//              python3 scripts/fetch-foods.py 15100065 raw.json    (원재료성식품)
//              python3 scripts/fetch-foods.py 15100066 proc.json   (가공식품)
// 2) 변환:     node scripts/build-foods.mjs food.json raw.json proc.json
import { readFile, writeFile } from 'node:fs/promises'

const [foodFile, rawFile, procFile] = process.argv.slice(2)
if (!procFile) {
  console.error('사용법: node scripts/build-foods.mjs <음식.json> <원재료.json> <가공식품.json>')
  process.exit(1)
}

const num = v => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
/** "70g", "600ml", "1,224 g", "1개(497g)" → 숫자. 없거나 5보다 작으면 null */
const size = v => {
  const text = String(v ?? '').replace(/,/g, '')
  // "1개(497g)"처럼 개수가 먼저 오는 값이 있어, g·ml 바로 앞의 숫자를 쓴다. 단위가 없으면 숫자만 있을 때만 받는다
  const m = text.match(/(\d+(?:\.\d+)?)\s*(?:g|ml|mL|ML)(?![a-z])/) ?? text.match(/^\s*(\d+(?:\.\d+)?)\s*$/)
  const n = m ? Number(m[1]) : NaN
  return Number.isFinite(n) && n >= 5 ? n : null
}
const clean = v => String(v ?? '').replace(/해당없음/g, '').trim()
/** 업체가 없는 음식은 어디서 낸 값인지(외식, 가정식, 급식)를 대신 적어 같은 이름끼리 구별되게 한다 */
const origin = v => clean(v).replace(/\(.*?\)/g, '').trim()

const foods = []
for (const file of [foodFile, rawFile, procFile]) {
  const { rows } = JSON.parse(await readFile(file, 'utf8'))
  for (const r of rows) {
    const kcal = num(r.ENERC)
    if (!r.FOOD_CD || !r.FOOD_NM || kcal === null) continue
    const liquid = /ml/i.test(r.NUT_CON_SRTR_QUA ?? '') ? 1 : 0
    // [코드, 이름, 업체, kcal, 탄수화물, 단백질, 지방, 당류, 나트륨, 액체(1=ml), 1회 제공량, 1개(전체) 중량] — 영양값은 100g(ml)당
    foods.push([
      r.FOOD_CD, String(r.FOOD_NM).trim(), clean(r.MFR_NM || r.REST_NM) || (r.FOOD_CD.startsWith('D') ? origin(r.FOOD_ORIGIN_NM) : ''),
      kcal, num(r.CHOCDF) ?? 0, num(r.PROT) ?? 0, num(r.FATCE) ?? 0, num(r.SUGAR), num(r.NAT),
      liquid, size(r.SERV_SIZE), size(r.FOOD_SIZE),
    ])
  }
}
// 코드가 겹치거나, 이름·업체·칼로리·단위가 모두 같은 것은 하나만 남긴다
const seen = new Set()
const unique = foods.filter(f => {
  const keys = [f[0], `${f[1]}|${f[2]}|${f[3]}|${f[9]}`]
  if (keys.some(k => seen.has(k))) return false
  keys.forEach(k => seen.add(k))
  return true
})
const out = {
  source: '식품의약품안전처 전국통합식품영양성분정보 표준데이터 (공공데이터포털)',
  version: new Date().toISOString().slice(0, 10),
  foods: unique,
}
await writeFile(new URL('../public/foods.json', import.meta.url), JSON.stringify(out))
// 앱은 이 버전과 폰에 저장한 버전이 다르면 음식 파일을 새로 받는다
await writeFile(
  new URL('../src/data/foodVersion.ts', import.meta.url),
  `/** public/foods.json의 버전. scripts/build-foods.mjs가 쓴다 */\nexport const FOOD_DATA_VERSION = '${out.version}'\n`,
)
console.log(`음식 ${unique.length}개`)
