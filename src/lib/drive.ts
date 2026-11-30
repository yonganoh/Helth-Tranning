/** 구글 드라이브에 두는 백업 파일 이름. 앱은 자기가 만든 이 파일만 볼 수 있다 (drive.file 권한) */
export const DRIVE_FILE_NAME = '운동기록-백업.json'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

export class DriveError extends Error {
  readonly status: number
  /** 로그인이 만료되어 다시 로그인하면 되는 경우 */
  readonly authExpired: boolean
  constructor(status: number) {
    super(`구글 드라이브 요청 실패 (${status})`)
    this.name = 'DriveError'
    this.status = status
    // 403은 로그인 만료가 아니라 권한·설정 문제다 (드라이브 API가 꺼져 있음, 요청 한도 등). 다시 로그인해도 풀리지 않는다
    this.authExpired = status === 401
  }
}

export interface DriveFile {
  id: string
  modifiedTime: string
  trashed?: boolean
}

async function call(token: string, url: string, init: RequestInit, fetcher: typeof fetch): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  const res = await fetcher(url, { ...init, headers })
  if (!res.ok) throw new DriveError(res.status)
  return res
}

export async function findBackupFile(token: string, fetcher: typeof fetch = fetch): Promise<DriveFile | null> {
  const params = new URLSearchParams({
    q: `name = '${DRIVE_FILE_NAME}' and trashed = false`,
    fields: 'files(id,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '1',
    spaces: 'drive',
  })
  const res = await call(token, `${API}?${params}`, { method: 'GET' }, fetcher)
  const body = (await res.json()) as { files?: DriveFile[] }
  return body.files?.[0] ?? null
}

async function createFile(token: string, text: string, fetcher: typeof fetch): Promise<DriveFile> {
  const boundary = `backup-${Math.random().toString(36).slice(2)}`
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name: DRIVE_FILE_NAME, mimeType: 'application/json' }),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    text,
    `--${boundary}--`,
    '',
  ].join('\r\n')
  const res = await call(
    token,
    `${UPLOAD}?uploadType=multipart&fields=id,modifiedTime`,
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body },
    fetcher,
  )
  return (await res.json()) as DriveFile
}

/** 백업 내용을 올린다. fileId가 있으면 그 파일을 바꾸고, 없거나 지워졌으면 새로 만든다 */
export async function uploadBackupText(token: string, fileId: string | null, text: string, fetcher: typeof fetch = fetch): Promise<DriveFile> {
  if (fileId) {
    try {
      const res = await call(
        token,
        `${UPLOAD}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,modifiedTime,trashed`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: text },
        fetcher,
      )
      const file = (await res.json()) as DriveFile
      // 휴지통에 든 파일에 계속 올리면 30일 뒤 함께 사라진다. 새 파일을 만든다
      if (!file.trashed) return file
    } catch (e) {
      if (!(e instanceof DriveError) || e.status !== 404) throw e
    }
  }
  return createFile(token, text, fetcher)
}

export async function downloadBackupText(token: string, fileId: string, fetcher: typeof fetch = fetch): Promise<string> {
  const res = await call(token, `${API}/${encodeURIComponent(fileId)}?alt=media`, { method: 'GET' }, fetcher)
  return res.text()
}
