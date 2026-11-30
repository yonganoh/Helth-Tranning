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

const terms = JSON.parse(await readFile(new URL('./ko-terms.json', import.meta.url), 'utf8'))
const phrases = Object.entries(terms.phrases).sort((a, b) => b[0].length - a[0].length)

// 영어 이름을 헬스장에서 쓰는 한글 표기로 옮긴다. 사전에 없는 낱말은 영어로 남긴다
function toKorean(name) {
  let text = ` ${name.replace(/[^A-Za-z0-9']+/g, ' ').trim().toLowerCase()} `
  const slots = []
  for (const [en, ko] of phrases) {
    text = text.split(` ${en} `).join(` \u0000${slots.length} `)
    slots.push(ko)
  }
  const original = name.replace(/[^A-Za-z0-9']+/g, ' ').trim().split(' ')
  const lower = original.map(w => w.toLowerCase())
  return text.trim().split(/\s+/).map(token => {
    if (token.startsWith('\u0000')) return slots[Number(token.slice(1))]
    if (token in terms.words) return terms.words[token]
    return original[lower.indexOf(token)] ?? token
  }).filter(Boolean).join(' ')
}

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
  out.push({
    id: e.id, name: featured[e.id] ?? toKorean(e.name), nameEn: e.name, part, mode, featured: e.id in featured,
    primaryMuscles: e.primaryMuscles ?? [], secondaryMuscles: e.secondaryMuscles ?? [], images: e.images ?? [],
  })
}
out.sort((a, b) => a.id.localeCompare(b.id))
await writeFile(new URL('../src/data/exercises.json', import.meta.url), JSON.stringify(out) + '\n')
const names = new Map()
for (const e of out) names.set(e.name, (names.get(e.name) ?? 0) + 1)
const dup = [...names].filter(([, n]) => n > 1).length
console.log(`같은 한글 이름 ${dup}건`)
console.log(`종목 ${out.length}개, 자주 쓰는 종목 ${out.filter(e => e.featured).length}개`)
