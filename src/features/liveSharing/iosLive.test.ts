import { afterEach, expect, it } from 'vitest'
import { liveConfig } from '../../../ios/liveConfig'
import { extractLiveActivityHash } from '../sharing/sharedLinkHandoff'
import { createLiveActivityClient } from './liveActivityApi'
import { buildLiveActivityUrl } from './liveActivityLink'
import { canOfferLive, installIosLive, liveInviteUrl } from './iosLive'

const inviteBase = 'https://tally.test/splitbill/'
const supabaseUrl = 'https://live-sharing.test'
const settings = {
  TALLY_IOS_SUPABASE_URL: supabaseUrl,
  TALLY_IOS_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  TALLY_IOS_INVITE_BASE: inviteBase,
}

afterEach(() => {
  installIosLive(undefined)
  delete document.documentElement.dataset.platform
})

it('requires an explicit, complete iOS pairing and ignores ambient web config', () => {
  expect(liveConfig({ VITE_SUPABASE_URL: supabaseUrl })).toBeNull()
  expect(() => liveConfig({ TALLY_IOS_INVITE_BASE: inviteBase })).toThrow()
  for (const invalid of [
    { TALLY_IOS_INVITE_BASE: 'http://example.test/' },
    { TALLY_IOS_SUPABASE_URL: supabaseUrl + '/path' },
    { TALLY_IOS_SUPABASE_PUBLISHABLE_KEY: 'wrong-kind' },
  ]) expect(() => liveConfig({ ...settings, ...invalid })).toThrow()
})

it('keeps internal navigation local and only imports links for the paired site', () => {
  document.documentElement.dataset.platform = 'ios'
  const pairing = liveConfig(settings)!
  expect(canOfferLive()).toBe(false)
  installIosLive({ client: createLiveActivityClient(pairing), inviteBase: pairing.inviteBase })
  expect(canOfferLive()).toBe(true)
  const credentials = { code: 'A1B2C3D4E5', editToken: 'a'.repeat(64) }
  const internal = new URL(buildLiveActivityUrl(credentials))
  const invite = new URL(liveInviteUrl(credentials))
  expect(internal.origin).toBe(location.origin)
  expect(invite.href.startsWith(inviteBase)).toBe(true)
  expect(extractLiveActivityHash(invite.href) === internal.hash).toBe(true)
  expect(extractLiveActivityHash(internal.href)).toBeNull()
  expect(extractLiveActivityHash(inviteBase + 'other/' + invite.hash)).toBeNull()
  expect(extractLiveActivityHash(invite.hash)).toBeNull()
})

it('keeps iPhone drafting off unless individually enabled for the paired project', () => {
  expect(liveConfig({ ...settings, VITE_AI_EXPENSE_ENABLED: 'true', VITE_RECEIPT_SPLIT_ENABLED: 'true' }))
    .toMatchObject({ aiEnabled: false, receiptEnabled: false })
  expect(liveConfig({ ...settings, TALLY_IOS_AI_EXPENSE_ENABLED: 'true' }))
    .toMatchObject({ aiEnabled: true, receiptEnabled: false })
  expect(liveConfig({ ...settings, TALLY_IOS_RECEIPT_SPLIT_ENABLED: 'true', TALLY_IOS_AI_EXPENSE_ENABLED: '1' }))
    .toMatchObject({ aiEnabled: false, receiptEnabled: true })
  expect(() => liveConfig({ TALLY_IOS_AI_EXPENSE_ENABLED: 'true' })).toThrow()
})
