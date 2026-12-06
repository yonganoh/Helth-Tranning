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
const stretchTerms = JSON.parse(await readFile(new URL('./ko-stretch-terms.json', import.meta.url), 'utf8'))

// 영어 이름을 한글 표기로 옮긴다. 사전에 없는 낱말은 영어로 남긴다
function translator(phraseMap, wordMap) {
  const phrases = Object.entries(phraseMap).sort((a, b) => b[0].length - a[0].length)
  return name => {
    const clean = name.replace(/[^A-Za-z0-9']+/g, ' ').trim()
    let text = ` ${clean.toLowerCase()} `
    const slots = []
    for (const [en, ko] of phrases) {
      text = text.split(` ${en} `).join(` \u0000${slots.length} `)
      slots.push(ko)
    }
    const original = clean.split(' ')
    const lower = original.map(w => w.toLowerCase())
    return text.trim().split(/\s+/).map(token => {
      if (token.startsWith('\u0000')) return slots[Number(token.slice(1))]
      if (token in wordMap) return wordMap[token]
      return original[lower.indexOf(token)] ?? token
    }).filter(Boolean).join(' ')
  }
}
const toKorean = translator(terms.phrases, terms.words)
// 스트레칭은 신체 부위를 우리말로 적는 사전을 먼저 쓰고, 없으면 종목 사전을 쓴다
const toKoreanStretch = translator({ ...terms.phrases, ...stretchTerms.phrases }, { ...terms.words, ...stretchTerms.words })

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

// 스트레칭 목록: 움직이는 동작과 폼롤러는 운동 전, 나머지는 운동 후
const preRule = new RegExp(stretchTerms.pre, 'i')
const noSuffix = new RegExp(stretchTerms.noSuffix)
const missingStretch = [...stretchTerms.featured, ...stretchTerms.pinned].filter(id => !ids.has(id))
if (missingStretch.length) {
  console.error('ko-stretch-terms.json의 featured에 원본에 없는 id가 있습니다:', missingStretch.join(', '))
  process.exit(1)
}
const stretches = raw
  .filter(e => e.category === 'stretching' && MUSCLE_TO_PART[e.primaryMuscles?.[0]])
  .map(e => {
    const when = preRule.test(e.name) ? 'pre' : 'post'
    const ko = toKoreanStretch(e.name)
    // "내전근"처럼 부위 이름만 남는 운동 후 동작은 뒤에 "스트레칭"을 붙인다
    const name = when === 'post' && !noSuffix.test(ko) ? `${ko} 스트레칭` : ko
    const rank = stretchTerms.featured.indexOf(e.id)
    return {
      id: e.id, name, nameEn: e.name, part: MUSCLE_TO_PART[e.primaryMuscles[0]], when, sec: 30, images: e.images ?? [],
      // 늘려 주는 근육. 앞이 주 근육이다. 그날 한 운동의 근육에 맞춰 동작을 고를 때 쓴다
      muscles: [...new Set([...(e.primaryMuscles ?? []), ...(e.secondaryMuscles ?? [])])],
      // 흔한 동작이 먼저 나오게 하는 순서. 목록에 없으면 뒤로 간다
      order: rank === -1 ? 999 : rank,
      // 부위와 상관없이 항상 보여 주는 동작 (무릎 관리 묶음). 설정에서 끄고 켠다
      pinned: stretchTerms.pinned.includes(e.id),
    }
  })
  .sort((a, b) => a.id.localeCompare(b.id))
await writeFile(new URL('../src/data/stretches.json', import.meta.url), JSON.stringify(stretches) + '\n')
console.log(`스트레칭 ${stretches.length}개 (운동 전 ${stretches.filter(x => x.when === 'pre').length}개)`)
