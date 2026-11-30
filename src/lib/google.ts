import { DRIVE_SCOPE } from './drive'

// 구글 로그인 스크립트(Google Identity Services)가 window에 올려 주는 것 중 쓰는 부분만 적는다
interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
}
interface TokenClient {
  requestAccessToken(options?: { prompt?: string }): void
}
interface GoogleAccounts {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string
        scope: string
        callback: (response: TokenResponse) => void
        error_callback?: (error: { type: string }) => void
      }): TokenClient
      revoke(token: string, done?: () => void): void
    }
  }
}
declare global {
  interface Window {
    google?: GoogleAccounts
  }
}

const SCRIPT = 'https://accounts.google.com/gsi/client'
let loading: Promise<GoogleAccounts> | null = null

/** 로그인 스크립트를 미리 받아 둔다. 버튼을 누른 뒤에 받기 시작하면 그사이 브라우저가 로그인 창을 막을 수 있다 */
export function preloadGoogle(): void {
  void loadGoogle().catch(() => {})
}

function loadGoogle(): Promise<GoogleAccounts> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google)
  loading ??= new Promise<GoogleAccounts>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = SCRIPT
    el.async = true
    el.onload = () => {
      if (window.google) return resolve(window.google)
      loading = null
      reject(new Error('구글 로그인 스크립트를 쓸 수 없습니다'))
    }
    el.onerror = () => {
      loading = null
      reject(new Error('구글 로그인 스크립트를 받지 못했습니다. 인터넷 연결을 확인하세요'))
    }
    document.head.append(el)
  })
  return loading
}

let cached: { clientId: string; token: string; expiresAt: number } | null = null

/**
 * 드라이브에 쓸 수 있는 임시 열쇠(액세스 토큰)를 받는다. 한 시간쯤 쓰고 버려진다.
 * 구글이 작은 창을 띄워 확인하므로, 버튼을 누른 직후에 불러야 브라우저가 창을 막지 않는다.
 */
export async function getGoogleToken(clientId: string): Promise<string> {
  if (cached && cached.clientId === clientId && cached.expiresAt > Date.now() + 60_000) return cached.token
  const google = await loadGoogle()
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('구글 로그인 응답이 없습니다')), 120_000)
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: response => {
        clearTimeout(timer)
        if (!response.access_token) {
          reject(new Error(response.error ?? '구글 로그인이 취소되었습니다'))
          return
        }
        cached = { clientId, token: response.access_token, expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000 }
        resolve(response.access_token)
      },
      error_callback: error => {
        clearTimeout(timer)
        if (error.type === 'popup_failed_to_open') reject(new Error('구글 로그인 창이 막혔습니다. 설정의 「지금 백업」을 눌러 주세요'))
        else if (error.type === 'popup_closed') reject(new Error('구글 로그인이 취소되었습니다'))
        else {
          reject(new Error(
            `구글 로그인에 실패했습니다 (${error.type}). 구글 클라우드의 승인된 JavaScript 원본에 ${window.location.origin} 이 들어 있는지 확인하세요`,
          ))
        }
      },
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** 받아 둔 열쇠를 잊는다 (만료됐을 때). 구글에 준 동의는 그대로 둔다 */
export function forgetGoogleToken(): void {
  cached = null
}

/** 연결을 끊을 때: 열쇠를 잊고, 구글에 준 동의도 거둔다 */
export function revokeGoogleToken(): void {
  const token = cached?.token
  cached = null
  if (token) window.google?.accounts.oauth2.revoke(token)
}
