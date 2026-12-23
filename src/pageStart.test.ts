import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY } from './data/storage'
import { resolveLocale } from './i18n/localization'

const script = readFileSync(resolve(process.cwd(), 'public/theme-init.js'), 'utf8')

type Visit = { saved?: Record<string, string>; hash?: string; languages?: string[]; timeZone?: string; embedded?: boolean; storageBlocked?: boolean }

/** Runs the script the page loads before anything is drawn, and says whether it hid the built-in first screen. */
function hidesFirstScreen({ saved = {}, hash = '', languages = ['en-US'], timeZone = 'America/New_York', embedded = false, storageBlocked = false }: Visit = {}) {
  const page = document.implementation.createHTMLDocument()
  const self = {}
  const storage = {
    getItem(key: string) {
      if (storageBlocked) throw new DOMException('Blocked', 'SecurityError')
      return saved[key] ?? null
    },
  }
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)
  new Function('window', 'document', 'localStorage', 'navigator', script)(
    { self, top: embedded ? {} : self, location: { hash }, matchMedia: () => ({ matches: false }) }, page, storage, { languages },
  )
  expect(page.documentElement.dataset.theme).toBe('light')
  return 'hideFirstScreen' in page.documentElement.dataset
}

afterEach(() => vi.restoreAllMocks())

describe('the first screen built into the page', () => {
  it('shows for a first-time visitor and for search engines', () => {
    expect(hidesFirstScreen()).toBe(false)
  })

  it('stays hidden for anyone who has opened Tally before', () => {
    expect(hidesFirstScreen({ saved: { [STORAGE_KEY]: '{"groups":[],"friends":[],"expenses":[],"selectedGroupId":null}' } })).toBe(true)
  })

  it('stays hidden when a link opens an activity or a guide', () => {
    expect(hidesFirstScreen({ hash: '#live=A1B2C3D4E5.token' })).toBe(true)
    expect(hidesFirstScreen({ hash: '#agents' })).toBe(true)
  })

  it('stays hidden inside another website, where Tally refuses to run', () => {
    expect(hidesFirstScreen({ embedded: true })).toBe(true)
  })

  it('still shows when browser storage is blocked', () => {
    expect(hidesFirstScreen({ storageBlocked: true })).toBe(false)
  })

  it.each<[string[], string]>([
    [['zh-CN'], 'America/New_York'],
    [['zh-Hans-SG', 'en'], 'Asia/Singapore'],
    [['zh'], 'UTC'],
    [['en-US'], 'Asia/Shanghai'],
    [['en-US'], 'Asia/Urumqi'],
    [['en-US'], 'Asia/Chongqing'],
    [['en-US'], 'Asia/Harbin'],
    [['en-US'], 'Asia/Kashgar'],
    [['en-GB', 'zh-CN'], 'Europe/London'],
    [['fr', 'zh-CN'], 'Europe/Paris'],
    [['fr', 'en'], 'Europe/Paris'],
    [['zh-TW'], 'Asia/Taipei'],
    [[], 'UTC'],
  ])('is hidden for %j in %s only if the app would open in Chinese', (languages, timeZone) => {
    expect(hidesFirstScreen({ languages, timeZone })).toBe(resolveLocale(null, languages, timeZone) === 'zh-CN')
  })
})
