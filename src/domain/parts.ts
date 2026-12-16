import type { PartId, Settings } from './types'

export const PART_IDS: PartId[] = ['chest', 'back', 'shoulder', 'arm', 'core', 'leg', 'cardio']
/** 인체 그림과 부위 버튼에 나오는 근력 부위 */
export const STRENGTH_PARTS: PartId[] = ['chest', 'back', 'shoulder', 'arm', 'core', 'leg']

export const DEFAULT_SETTINGS: Settings = {
  restDefaultSec: 90,
  weightStep: 2.5,
  unit: 'kg',
  sound: true,
  vibrate: true,
  notify: false,
  theme: 'system',
  weekStart: 1,
  partNames: { chest: '가슴', back: '등', shoulder: '어깨', arm: '팔', core: '코어', leg: '하체', cardio: '유산소' },
  partColors: {
    // 색맹 구분과 명도 대비를 검사해 통과한 조합이다. 바꿀 때는 다시 검사한다
    chest: '#e5484d', back: '#3b82f6', shoulder: '#d97706', arm: '#8b5cf6',
    core: '#0891b2', leg: '#2f9e44', cardio: '#d6409f',
  },
}

/** free-exercise-db의 근육 이름 → 앱 부위 */
export const MUSCLE_TO_PART: Record<string, PartId> = {
  chest: 'chest',
  lats: 'back', 'middle back': 'back', 'lower back': 'back', traps: 'back',
  shoulders: 'shoulder', neck: 'shoulder',
  biceps: 'arm', triceps: 'arm', forearms: 'arm',
  abdominals: 'core',
  quadriceps: 'leg', hamstrings: 'leg', calves: 'leg', glutes: 'leg', abductors: 'leg', adductors: 'leg',
}
