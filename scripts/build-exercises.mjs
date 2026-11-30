// 오픈소스 종목 데이터(yuhonas/free-exercise-db, Unlicense)를 앱용 목록으로 바꾼다.
// 실행: node scripts/build-exercises.mjs [원본 JSON 경로]
import { readFile, writeFile } from 'node:fs/promises'

const SOURCE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'

// src/domain/parts.ts의 MUSCLE_TO_PART와 같은 표
const MUSCLE_TO_PART = {
  chest: 'chest',
  lats: 'back', 'middle back': 'back', 'lower back': 'back', traps: 'back',
  shoulders: 'shoulder', neck: 'shoulder',
  biceps: 'arm', triceps: 'arm', forearms: 'arm',
  abdominals: 'core',
  quadriceps: 'leg', hamstrings: 'leg', calves: 'leg', glutes: 'leg', abductors: 'leg', adductors: 'leg',
}
const EXCLUDED = new Set(['stretching', 'cardio'])
const isTimed = name => /\bplank\b/i.test(name) && !/push/i.test(name)

const local = process.argv[2]
const raw = local ? JSON.parse(await readFile(local, 'utf8')) : await (await fetch(SOURCE)).json()
const featured = JSON.parse(await readFile(new URL('./featured.ko.json', import.meta.url), 'utf8'))

const ids = new Set(raw.map(e => e.id))
const missing = Object.keys(featured).filter(id => !ids.has(id))
if (missing.length) {
  console.error('featured.ko.json에 원본에 없는 id가 있습니다:', missing.join(', '))
  process.exit(1)
}

const out = []
for (const e of raw) {
  if (EXCLUDED.has(e.category)) continue
  const part = MUSCLE_TO_PART[e.primaryMuscles?.[0]]
  if (!part) continue
  const mode = isTimed(e.name) ? 'time' : e.equipment === 'body only' ? 'reps' : 'weight_reps'
  out.push({ id: e.id, name: featured[e.id] ?? e.name, nameEn: e.name, part, mode, featured: e.id in featured })
}
out.sort((a, b) => a.id.localeCompare(b.id))
await writeFile(new URL('../src/data/exercises.json', import.meta.url), JSON.stringify(out) + '\n')
console.log(`종목 ${out.length}개, 자주 쓰는 종목 ${out.filter(e => e.featured).length}개`)
