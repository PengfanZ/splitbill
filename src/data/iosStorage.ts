import { z } from 'zod'
import { CHANGELOG_SEEN_STORAGE_KEY } from '../features/changelog/changelog'
import { LIVE_ACTIVITY_BOOKMARKS_KEY } from '../features/liveSharing/useLiveActivityBookmarks'
import { LIVE_ACTIVITY_MIRRORS_KEY } from '../features/liveSharing/useLiveActivityMirrors'
import { LOCALE_STORAGE_KEY } from '../i18n/localization'
import { THEME_STORAGE_KEY } from '../theme/theme'
import { ACTIVITY_IDENTITY_KEY } from './activityIdentity'
import { IDENTITY_KEY, parseIdentity } from './identity'
import { EMPTY_STATE, parseState, STORAGE_KEY } from './storage'
import { VIEW_CURRENCY_KEY } from './viewCurrency'

// Local values may be staged in WebKit. Live credentials and their cached
// activity records belong only in the protected native file.
const liveKeys = [LIVE_ACTIVITY_BOOKMARKS_KEY, LIVE_ACTIVITY_MIRRORS_KEY] as const
const keys = [STORAGE_KEY, IDENTITY_KEY, ACTIVITY_IDENTITY_KEY, VIEW_CURRENCY_KEY, LOCALE_STORAGE_KEY, THEME_STORAGE_KEY, CHANGELOG_SEEN_STORAGE_KEY] as const
const pendingKey = 'tally:ios-pending:v1'
const snapshotSchema = z.strictObject({
  version: z.literal(1),
  live: z.strictObject({
    scope: z.string().min(1),
    values: z.partialRecord(z.enum(liveKeys), z.string()),
  }).optional(),
  revision: z.int().positive(),
  values: z.partialRecord(z.enum(keys), z.string()),
})
type Snapshot = z.infer<typeof snapshotSchema>
export type NativeFiles = {
  read(): Promise<{ snapshot: string | null }>
  write(options: { snapshot: string }): Promise<void>
}

function decode(raw: string): Snapshot {
  const snapshot = snapshotSchema.parse(JSON.parse(raw))
  const state = snapshot.values[STORAGE_KEY]
  const identity = snapshot.values[IDENTITY_KEY]
  // A parser's empty fallback must never be saved over a damaged file.
  if (state === undefined || parseState(state) === EMPTY_STATE
      || (identity !== undefined && !parseIdentity(identity))) throw new Error('Invalid saved data')
  return snapshot
}

function migrate(legacy: Storage): Snapshot {
  const values: Snapshot['values'] = { [STORAGE_KEY]: JSON.stringify(EMPTY_STATE) }
  for (const key of keys) {
    const value = legacy.getItem(key)
    if (value !== null) values[key] = value
  }
  return decode(JSON.stringify({ version: 1, revision: 1, values }))
}

/** React reads synchronously. Open the native file before mounting, then serialize
 * writes. A pending revision survives a reload between editing and acknowledgement. */
export async function openIosStorage(files: NativeFiles, legacy: Storage, reportFailure: (failed: boolean) => void, liveScope?: string) {
  const { snapshot } = await files.read()
  const native = snapshot === null ? null : decode(snapshot)
  const pending = legacy.getItem(pendingKey)
  const staged = pending === null ? null : decode(pending)
  const current = staged && (!native || staged.revision > native.revision)
    ? { ...staged, live: native?.live }
    : native ?? migrate(legacy)
  if (current !== native) await files.write({ snapshot: JSON.stringify(current) })
  // Only retire the old copy after the replacement is on disk.
  legacy.removeItem(pendingKey)
  for (const key of keys) legacy.removeItem(key)

  let writing = false
  let committed = current.revision
  async function flush() {
    if (writing || committed === current.revision) return
    writing = true
    try {
      while (committed !== current.revision) {
        const revision = current.revision
        await files.write({ snapshot: JSON.stringify(current) })
        committed = revision
      }
      legacy.removeItem(pendingKey)
      reportFailure(false)
    } catch {
      reportFailure(true)
    } finally {
      writing = false
    }
  }

  return {
    // Never replay saved credentials against a different project. A local-only
    // build can still open an existing recovery copy read-only.
    liveCompatible: !current.live || current.live.scope === liveScope,
    getItem(key: string) {
      if (key === LIVE_ACTIVITY_BOOKMARKS_KEY || key === LIVE_ACTIVITY_MIRRORS_KEY) {
        return current.live?.values[key] ?? null
      }
      return current.values[key as keyof Snapshot['values']] ?? null
    },
    setItem(key: string, value: string) {
      if (key === LIVE_ACTIVITY_BOOKMARKS_KEY || key === LIVE_ACTIVITY_MIRRORS_KEY) {
        if (!current.live) {
          if (!liveScope || value === '{}') return
          current.live = { scope: liveScope, values: {} }
        }
        if (current.live.values[key] === value) return
        if (value === '{}') {
          delete current.live.values[key]
          if (!Object.keys(current.live.values).length) delete current.live
        } else {
          current.live.values[key] = value
        }
        current.revision++
        void flush()
        return
      }
      if (!keys.some(allowed => key === allowed)) return
      const field = key as keyof Snapshot['values']
      if (current.values[field] === value) return
      current.values[field] = value
      current.revision++
      try {
        const { version, revision, values } = current
        legacy.setItem(pendingKey, JSON.stringify({ version, revision, values }))
      } catch {
        // A full WebKit quota must not prevent the native save.
      }
      void flush()
    },
    flush,
  }
}
