import { DRIVE_FILE_NAME, downloadBackupText, DriveError, findBackupFile, uploadBackupText } from './drive'

const TOKEN = 'tok-123'
type Call = { url: string; init: RequestInit }

function fakeFetch(responses: { status?: number; json?: unknown; text?: string }[]) {
  const calls: Call[] = []
  const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    const r = responses.shift() ?? { status: 500 }
    return new Response(r.text ?? JSON.stringify(r.json ?? {}), { status: r.status ?? 200 })
  }) as typeof fetch
  return { fetcher, calls }
}
const auth = (c: Call) => new Headers(c.init.headers).get('Authorization')

test('드라이브에서 이 앱의 백업 파일을 이름으로 찾는다', async () => {
  const { fetcher, calls } = fakeFetch([{ json: { files: [{ id: 'f1', modifiedTime: '2026-11-28T00:00:00Z' }] } }])
  expect(await findBackupFile(TOKEN, fetcher)).toEqual({ id: 'f1', modifiedTime: '2026-11-28T00:00:00Z' })
  const url = new URL(calls[0].url)
  expect(url.origin + url.pathname).toBe('https://www.googleapis.com/drive/v3/files')
  expect(url.searchParams.get('q')).toBe(`name = '${DRIVE_FILE_NAME}' and trashed = false`)
  expect(auth(calls[0])).toBe('Bearer tok-123')
})

test('백업 파일이 없으면 null이다', async () => {
  const { fetcher } = fakeFetch([{ json: { files: [] } }])
  expect(await findBackupFile(TOKEN, fetcher)).toBeNull()
})

test('파일이 없으면 새로 만들어 올린다', async () => {
  const { fetcher, calls } = fakeFetch([{ json: { id: 'new1', modifiedTime: 't' } }])
  expect(await uploadBackupText(TOKEN, null, '{"a":1}', fetcher)).toEqual({ id: 'new1', modifiedTime: 't' })
  expect(calls[0].init.method).toBe('POST')
  expect(calls[0].url).toContain('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart')
  const body = String(calls[0].init.body)
  expect(body).toContain(`"name":"${DRIVE_FILE_NAME}"`)
  expect(body).toContain('{"a":1}')
  expect(new Headers(calls[0].init.headers).get('Content-Type')).toMatch(/^multipart\/related; boundary=/)
})

test('파일이 있으면 그 파일의 내용을 바꾼다', async () => {
  const { fetcher, calls } = fakeFetch([{ json: { id: 'f1', modifiedTime: 't2' } }])
  expect(await uploadBackupText(TOKEN, 'f1', '{"a":2}', fetcher)).toMatchObject({ id: 'f1', modifiedTime: 't2' })
  expect(calls[0].init.method).toBe('PATCH')
  expect(calls[0].url).toContain('https://www.googleapis.com/upload/drive/v3/files/f1?uploadType=media')
  expect(calls[0].init.body).toBe('{"a":2}')
})

test('기억하던 파일이 드라이브에서 지워졌으면 새로 만든다', async () => {
  const { fetcher, calls } = fakeFetch([{ status: 404 }, { json: { id: 'new2', modifiedTime: 't3' } }])
  expect(await uploadBackupText(TOKEN, 'gone', '{}', fetcher)).toEqual({ id: 'new2', modifiedTime: 't3' })
  expect(calls.map(c => c.init.method)).toEqual(['PATCH', 'POST'])
})

test('백업 내용을 내려받는다', async () => {
  const { fetcher, calls } = fakeFetch([{ text: '{"app":"workout-log"}' }])
  expect(await downloadBackupText(TOKEN, 'f1', fetcher)).toBe('{"app":"workout-log"}')
  expect(calls[0].url).toBe('https://www.googleapis.com/drive/v3/files/f1?alt=media')
})

test('로그인이 만료됐으면 그렇다고 알 수 있는 오류를 낸다', async () => {
  const { fetcher } = fakeFetch([{ status: 401 }])
  await expect(findBackupFile(TOKEN, fetcher)).rejects.toMatchObject({ name: 'DriveError', status: 401, authExpired: true })
  const again = fakeFetch([{ status: 500 }])
  await expect(downloadBackupText(TOKEN, 'f1', again.fetcher)).rejects.toBeInstanceOf(DriveError)
})

test('기억하던 파일이 휴지통에 있으면 거기에 올리지 않고 새로 만든다', async () => {
  const { fetcher, calls } = fakeFetch([{ json: { id: 'f1', modifiedTime: 't', trashed: true } }, { json: { id: 'new3', modifiedTime: 't4' } }])
  expect(await uploadBackupText(TOKEN, 'f1', '{}', fetcher)).toEqual({ id: 'new3', modifiedTime: 't4' })
  expect(calls[0].url).toContain('fields=id,modifiedTime,trashed')
  expect(calls.map(c => c.init.method)).toEqual(['PATCH', 'POST'])
})

test('권한 문제(403)는 로그인 만료로 보지 않는다', async () => {
  const { fetcher } = fakeFetch([{ status: 403 }])
  await expect(findBackupFile(TOKEN, fetcher)).rejects.toMatchObject({ status: 403, authExpired: false })
})
