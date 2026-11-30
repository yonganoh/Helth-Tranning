import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/db/db'
import { getDriveState, type DriveDeps } from '@/db/driveSync'
import { sessionsOn } from '@/db/repo'
import { BENCH, resetDb, seedFinished } from '@/test/fixtures'
import { DriveManager } from './DriveManager'

let stored: { id: string; text: string } | null
let failWith: Error | null
const deps: DriveDeps = {
  now: () => Date.now(),
  getToken: async () => {
    if (failWith) throw failWith
    return 'tok'
  },
  forgetToken: () => {},
  find: async () => (stored ? { id: stored.id, modifiedTime: 't' } : null),
  upload: async (_t, fileId, text) => {
    stored = { id: fileId ?? 'file-1', text }
    return { id: stored.id, modifiedTime: 't' }
  },
  download: async () => stored?.text ?? '',
}

beforeEach(async () => {
  stored = null
  failWith = null
  await resetDb()
  await seedFinished('2026-11-20', [[BENCH, [[60, 10]]]])
})

async function connect() {
  render(<DriveManager deps={deps} />)
  await userEvent.type(await screen.findByLabelText('구글 클라이언트 ID'), '123-abc.apps.googleusercontent.com')
  await userEvent.click(screen.getByRole('button', { name: '구글 드라이브 연결' }))
  await screen.findByText(/마지막 드라이브 백업: 오늘/)
}

test('클라이언트 ID 없이 연결을 누르면 이유를 알려 준다', async () => {
  render(<DriveManager deps={deps} />)
  await userEvent.click(await screen.findByRole('button', { name: '구글 드라이브 연결' }))
  expect(await screen.findByText('클라이언트 ID를 먼저 넣어 주세요')).toBeInTheDocument()
  expect((await getDriveState()).connected).toBe(false)
})

test('클라이언트 ID를 넣고 연결하면 바로 올리고 상태를 보여 준다', async () => {
  await connect()
  expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
  expect(await getDriveState()).toMatchObject({ clientId: '123-abc.apps.googleusercontent.com', connected: true })
  expect(screen.getByText('운동이나 신체 기록을 저장할 때마다 자동으로 올립니다.')).toBeInTheDocument()
})

test('로그인에 실패하면 연결되지 않고 이유를 보여 준다', async () => {
  failWith = new Error('구글 로그인이 취소되었습니다')
  render(<DriveManager deps={deps} />)
  await userEvent.type(await screen.findByLabelText('구글 클라이언트 ID'), 'abc')
  await userEvent.click(screen.getByRole('button', { name: '구글 드라이브 연결' }))
  expect(await screen.findByText('구글 로그인이 취소되었습니다')).toBeInTheDocument()
  expect((await getDriveState()).connected).toBe(false)
})

test('올리지 못한 기록이 있으면 알려 주고, 지금 백업으로 다시 올린다', async () => {
  await connect()
  await db.kv.put({ key: 'drive', value: { ...(await getDriveState()), pending: true, error: '구글 로그인 창이 막혔습니다' } })
  expect(await screen.findByText(/아직 드라이브에 올리지 못한 기록이 있습니다/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '지금 백업' }))
  await waitFor(async () => expect((await getDriveState()).pending).toBe(false))
  await waitFor(() => expect(screen.queryByText(/아직 드라이브에 올리지 못한 기록이 있습니다/)).not.toBeInTheDocument())
})

test('드라이브의 백업으로 복원할 수 있고, 확인을 거친다', async () => {
  await connect()
  await db.sessions.clear()
  await userEvent.click(screen.getByRole('button', { name: '드라이브에서 복원' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(/운동 1건/)).toBeInTheDocument()
  expect(await sessionsOn('2026-11-20')).toHaveLength(0)
  await userEvent.click(within(dialog).getByRole('button', { name: '복원' }))
  expect(await screen.findByText('복원했습니다.')).toBeInTheDocument()
  expect(await sessionsOn('2026-11-20')).toHaveLength(1)
  expect((await getDriveState()).connected).toBe(true)
})

test('연결을 끊을 수 있다', async () => {
  await connect()
  await userEvent.click(screen.getByRole('button', { name: '연결 끊기' }))
  expect(await screen.findByRole('button', { name: '구글 드라이브 연결' })).toBeInTheDocument()
  expect((await getDriveState()).connected).toBe(false)
})

describe('드라이브에 이미 백업이 있는 새 폰', () => {
  async function connectToExisting() {
    render(<DriveManager deps={deps} />)
    await userEvent.type(await screen.findByLabelText('구글 클라이언트 ID'), 'abc')
    // 다른 폰에서 올려 둔 백업: 운동 1건
    const { exportBackup } = await import('@/db/backup')
    stored = { id: 'old-file', text: JSON.stringify(await exportBackup(Date.now())) }
    await db.sessions.clear()
    await userEvent.click(screen.getByRole('button', { name: '구글 드라이브 연결' }))
    await screen.findByText(/드라이브에 이미 백업이 있습니다/)
  }

  test('연결하면 덮어쓰지 않고 둘 중 하나를 고르게 한다', async () => {
    await connectToExisting()
    expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
    expect(screen.getByRole('button', { name: '드라이브 백업으로 복원' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '이 폰의 기록으로 덮어쓰기' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '지금 백업' })).not.toBeInTheDocument()
  })

  test('복원을 고르면 드라이브의 기록이 폰에 들어오고 백업은 그대로다', async () => {
    await connectToExisting()
    const before = stored!.text
    await userEvent.click(screen.getByRole('button', { name: '드라이브 백업으로 복원' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '복원' }))
    expect(await screen.findByText('복원했습니다.')).toBeInTheDocument()
    expect(await sessionsOn('2026-11-20')).toHaveLength(1)
    expect(stored!.text).toBe(before)
    expect(await getDriveState()).toMatchObject({ conflict: null, fileId: 'old-file' })
    expect(await screen.findByRole('button', { name: '지금 백업' })).toBeInTheDocument()
  })

  test('덮어쓰기는 한 번 더 확인한 뒤에 올린다', async () => {
    await connectToExisting()
    await userEvent.click(screen.getByRole('button', { name: '이 폰의 기록으로 덮어쓰기' }))
    const dialog = await screen.findByRole('dialog')
    expect(JSON.parse(stored!.text).data.sessions).toHaveLength(1)
    await userEvent.click(within(dialog).getByRole('button', { name: '덮어쓰기' }))
    await waitFor(() => expect(JSON.parse(stored!.text).data.sessions).toHaveLength(0))
    expect((await getDriveState()).conflict).toBeNull()
  })
})
