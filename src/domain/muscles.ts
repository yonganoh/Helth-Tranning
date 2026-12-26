/** 오픈소스 데이터의 근육 이름 → 한글 */
export const MUSCLE_KO: Record<string, string> = {
  abdominals: '복근', abductors: '외전근', adductors: '내전근', biceps: '이두', calves: '종아리', chest: '가슴',
  forearms: '전완', glutes: '둔근', hamstrings: '햄스트링', lats: '광배', 'lower back': '허리', 'middle back': '등 중앙',
  neck: '목', quadriceps: '대퇴사두', shoulders: '어깨', traps: '승모', triceps: '삼두',
}

/** 오픈소스 데이터의 근육 이름 → 인체 그림의 근육 이름 */
export const MUSCLE_ON_MAP: Record<string, string[]> = {
  abdominals: ['abs', 'obliques'], abductors: ['abductors'], adductors: ['adductor'], biceps: ['biceps'],
  calves: ['calves', 'left-soleus', 'right-soleus'], chest: ['chest'], forearms: ['forearm'], glutes: ['gluteal'],
  hamstrings: ['hamstring'], lats: ['upper-back'], 'lower back': ['lower-back'], 'middle back': ['upper-back'],
  neck: ['neck'], quadriceps: ['quadriceps'], shoulders: ['front-deltoids', 'back-deltoids'], traps: ['trapezius'],
  triceps: ['triceps'],
}

export const musclesKo = (names: string[]) => names.map(n => MUSCLE_KO[n] ?? n).join(', ')

/**
 * 자세 사진 주소. 오픈소스 저장소(yuhonas/free-exercise-db)에서 받는다.
 * 첫 주소가 안 되면 두 번째(CDN)를 써 본다.
 */
export const exerciseImageUrls = (path: string): [string, string] => [
  `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/${path}`,
  `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/${path}`,
]

/** 처음부터 넣어 둔 자세 영상 (종목 id → 주소). 앱에서 넣은 링크가 있으면 그것이 먼저다. 둘 다 없으면 유튜브 검색 */
export const EXERCISE_VIDEOS: Record<string, string> = {
  Barbell_Deadlift: 'https://www.instagram.com/reel/DcqDB7WhMZi/',
}

/** 유튜브에서 그 동작을 검색한 주소 */
export const videoSearchUrl = (query: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
