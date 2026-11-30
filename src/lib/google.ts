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

function loadGoogle(): Promise<GoogleAccounts> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google)
  loading ??= new Promise<GoogleAccounts>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = SCRIPT
    el.async = true
    el.onload = () => (window.google ? resolve(window.google) : reject(new Error('구글 로그인 스크립트를 쓸 수 없습니다')))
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
        reject(new Error(error.type === 'popup_failed_to_open' ? '구글 로그인 창이 막혔습니다' : '구글 로그인이 취소되었습니다'))
      },
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** 받아 둔 열쇠를 버린다 (만료됐거나 연결을 끊을 때) */
export function forgetGoogleToken(): void {
  const token = cached?.token
  cached = null
  if (token) window.google?.accounts.oauth2.revoke(token)
}
