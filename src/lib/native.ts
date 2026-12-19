import { Capacitor, registerPlugin } from '@capacitor/core'

/** 안드로이드 앱(APK)으로 열었는지. 웹(크롬)에서는 false */
export const isNative = Capacitor.isNativePlatform()

interface RestAlarmPlugin {
  schedule(o: { endAt: number; sound: boolean; vibrate: boolean }): Promise<{ exact: boolean; notifications: boolean }>
  cancel(): Promise<void>
  setPip(o: { enabled: boolean }): Promise<void>
  enterPip(): Promise<{ ok: boolean }>
  status(): Promise<{ notifications: boolean; exact: boolean; pip: boolean; pipAllowed: boolean }>
  holdPip(o: { ms: number }): Promise<void>
  openAppSettings(): Promise<void>
  askNotifications(): Promise<{ notifications: boolean }>
}

/** 휴대폰 알람·작은 창 (android/.../RestAlarmPlugin.java) */
export const RestAlarm = registerPlugin<RestAlarmPlugin>('RestAlarm')

/** 앱에서 쓴 알림 권한 질문은 한 번만 */
let asked = false
export async function askNativeNotificationsOnce(): Promise<void> {
  if (!isNative || asked) return
  asked = true
  try {
    await RestAlarm.askNotifications()
  } catch {
    // 권한 창을 못 띄워도 알람 소리·진동은 난다
  }
}

/** 앱이 스스로 공유 창·파일 고르기를 띄울 때 작은 창으로 줄어들지 않게 한다 */
export function holdNativePip(): void {
  if (isNative) void RestAlarm.holdPip({ ms: 120000 }).catch(() => {})
}

/** 파일을 휴대폰 공유 창으로 내보낸다 (드라이브, 내 파일, 카톡 등). 앱 안에서는 내려받기가 안 되기 때문 */
export async function shareFile(name: string, text: string): Promise<void> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
  holdNativePip()
  await Share.share({ title: name, files: [uri] })
}
