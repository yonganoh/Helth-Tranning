import type { CapacitorConfig } from '@capacitor/cli'

/** 안드로이드 앱(APK). 웹앱(dist)을 그대로 감싸고, 작은 창·알람은 android/ 안의 자바 코드가 맡는다 */
const config: CapacitorConfig = {
  appId: 'io.github.yonganoh.workoutlog',
  appName: '운동 기록',
  webDir: 'dist',
  android: { backgroundColor: '#eae5dc' },
}

export default config
