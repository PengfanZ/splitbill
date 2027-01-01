import { afterEach, expect, it, vi } from 'vitest'
import { hasSeenLatestChangelog, markLatestChangelogSeen } from '../features/changelog/changelog'
import { loadLocale, saveLocale } from '../i18n/localization'
import { loadThemePreference, saveThemePreference } from '../theme/theme'
import { deviceStorage, installDeviceStorage } from './deviceStorage'
import { createIdentity, IDENTITY_KEY, loadIdentity, saveIdentity } from './identity'
import { openIosStorage, type NativeFiles } from './iosStorage'
import { EMPTY_STATE, loadState, saveState, STORAGE_KEY } from './storage'

function disk(initial: string | null = null) {
  let snapshot = initial
  return {
    read: vi.fn(async () => ({ snapshot })),
    write: vi.fn(async (options: { snapshot: string }) => { snapshot = options.snapshot }),
  } satisfies NativeFiles
}

const trip = {
  ...EMPTY_STATE,
  groups: [{ id: 'trip', name: 'Weekend', emoji: '✦', memberIds: ['me'] }],
  selectedGroupId: 'trip',
}
const alice = createIdentity('Alice')
const pending = 'tally:ios-pending:v1'
const revision = (n: number, state = EMPTY_STATE) => JSON.stringify({
  version: 1, revision: n, values: { [STORAGE_KEY]: JSON.stringify(state) },
})

afterEach(() => {
  installDeviceStorage(undefined)
  vi.restoreAllMocks()
})

it('migrates Phase 1 local data once and restores it without any web view storage', async () => {
  const files = disk()
  saveState(trip)
  saveIdentity(alice)
  saveThemePreference('dark')
  saveLocale('zh-CN')
  markLatestChangelogSeen()
  localStorage.setItem('unrelated', 'ignore')
  const first = await openIosStorage(files, localStorage, vi.fn())
  expect(first.getItem('unrelated')).toBeNull()
  first.setItem('unrelated', 'still ignored')
  expect(localStorage.getItem('unrelated')).toBe('ignore')
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  expect((await files.read()).snapshot).not.toContain('unrelated')
  localStorage.clear()
  installDeviceStorage(await openIosStorage(files, localStorage, vi.fn()))
  expect(loadState()).toEqual(trip)
  expect(loadIdentity()).toEqual(alice)
  expect(loadLocale()).toBe('zh-CN')
  expect(hasSeenLatestChangelog()).toBe(true)
  expect(loadThemePreference()).toBe('dark')
  expect(files.write).toHaveBeenCalledTimes(1)
  installDeviceStorage(undefined)
  expect(deviceStorage()).toBe(localStorage)
  expect(loadIdentity()).toBeNull()
})

it('retains the old data if migration fails and never replaces unreadable data', async () => {
  const files = disk()
  saveState(trip)
  files.write.mockRejectedValueOnce(new Error('full'))
  await expect(openIosStorage(files, localStorage, vi.fn())).rejects.toThrow('full')
  expect(loadState()).toEqual(trip)
  for (const raw of ['bad', '{"version":2}', ...[{}, { [STORAGE_KEY]: '{}' },
    { [STORAGE_KEY]: JSON.stringify(trip), [IDENTITY_KEY]: '{}' }].map(values =>
      JSON.stringify({ version: 1, revision: 1, values }))]) {
    const broken = disk(raw)
    await expect(openIosStorage(broken, localStorage, vi.fn())).rejects.toThrow()
    expect(broken.write).not.toHaveBeenCalled()
  }
})

it('serializes writes and persists the newest edit without replaying a stale pending save', async () => {
  const files = disk(revision(1))
  const store = await openIosStorage(files, localStorage, vi.fn())
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  files.write.mockImplementationOnce(() => wait)
  store.setItem(STORAGE_KEY, JSON.stringify(EMPTY_STATE))
  expect(files.write).not.toHaveBeenCalled()
  store.setItem(STORAGE_KEY, JSON.stringify(trip))
  store.setItem(IDENTITY_KEY, JSON.stringify(alice))
  expect(files.write).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(pending)).toContain('Weekend')
  release()
  await vi.waitFor(() => expect(localStorage.getItem(pending)).toBeNull())
  localStorage.setItem(pending, revision(2))
  const restored = await openIosStorage(files, localStorage, vi.fn())
  expect(restored.getItem(STORAGE_KEY)).toContain('Weekend')
  expect(restored.getItem(IDENTITY_KEY)).toContain('Alice')
  await restored.flush()
  expect(files.write).toHaveBeenCalledTimes(2)
})

it('recovers an interrupted write on startup with or without a previous file', async () => {
  for (const initial of [null, revision(2)]) {
    localStorage.setItem(pending, revision(3, trip))
    const files = disk(initial)
    await openIosStorage(files, localStorage, vi.fn())
    expect((await files.read()).snapshot).toBe(revision(3, trip))
    expect(localStorage.getItem(pending)).toBeNull()
  }
})

it('surfaces disk errors and lets the user retry even if the web view has no space', async () => {
  const files = disk(revision(1))
  const notify = vi.fn()
  const storage = await openIosStorage(files, localStorage, notify)
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('quota') })
  files.write.mockRejectedValueOnce(new Error('full'))
  storage.setItem(STORAGE_KEY, JSON.stringify(trip))
  await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(true))
  await storage.flush()
  expect(notify).toHaveBeenLastCalledWith(false)
  expect((await files.read()).snapshot).toContain('Weekend')
})

it('keeps Live access in the native file and preserves it during local recovery', async () => {
  const files = disk()
  const bookmark = 'tally:live-activity-bookmarks:v1'
  const mirrors = 'tally:live-activity-mirrors:v1'
  const stored = JSON.stringify({ trip: { code: 'A1B2C3D4E5', editToken: 'a'.repeat(64) } })
  const preview = await openIosStorage(files, localStorage, vi.fn())
  preview.setItem(bookmark, stored)
  expect(preview.getItem(bookmark)).toBeNull()
  const store = await openIosStorage(files, localStorage, vi.fn(), 'preview')
  store.setItem(bookmark, '{}')
  store.setItem(bookmark, stored)
  store.setItem(bookmark, stored)
  store.setItem(mirrors, '{"trip":{}}')
  store.setItem(STORAGE_KEY, JSON.stringify(trip))
  expect(localStorage.getItem(pending)).not.toContain('editToken')
  await vi.waitFor(() => expect(localStorage.getItem(pending)).toBeNull())
  localStorage.setItem(pending, revision(9, trip))
  const same = await openIosStorage(files, localStorage, vi.fn(), 'preview')
  expect(same.liveCompatible).toBe(true)
  expect(same.getItem(bookmark) === stored).toBe(true)
  const other = await openIosStorage(files, localStorage, vi.fn(), 'other')
  expect(other.liveCompatible).toBe(false)
  expect(other.getItem(mirrors)).toBe('{"trip":{}}')
  expect(other.getItem(STORAGE_KEY)).toContain('Weekend')
  other.setItem(bookmark, '{}')
  other.setItem(mirrors, '{}')
  await vi.waitFor(() => expect(files.write.mock.calls.at(-1)?.[0].snapshot).not.toContain('scope'))
  expect((await openIosStorage(files, localStorage, vi.fn(), 'other')).liveCompatible).toBe(true)
})
