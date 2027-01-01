import { afterEach, expect, it, vi } from 'vitest'
import { canNativeShareCsv, deliverCsv } from '../dataExport/activityCsv'
import { installDeviceShare } from './deviceShare'
import { shareActivitySummary } from './shareActivity'
import { copyLink, shareLink } from './shareLink'

afterEach(() => installDeviceShare(undefined))

it('delivers just one image or CSV and preserves a cancelled share without copying', async () => {
  const file = vi.fn().mockResolvedValue('shared')
  const link = vi.fn().mockResolvedValue('cancelled')
  const copy = vi.fn().mockResolvedValue('copied')
  const opened = vi.fn()
  installDeviceShare({ file, link, copy })
  expect(await shareActivitySummary('Trip', 'ignore', new Blob(['png']), opened)).toBe('shared')
  expect(opened).toHaveBeenCalledOnce()
  expect(file).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png', name: 'trip.png' }))
  expect(canNativeShareCsv()).toBe(true)
  expect(await deliverCsv('abc', 'trip.csv')).toBe('shared')
  expect(file).toHaveBeenCalledWith(expect.objectContaining({ type: 'text/csv', name: 'trip.csv' }))
  expect(await shareLink('Trip', 'https://example.org/')).toBe('cancelled')
  expect(copy).not.toHaveBeenCalled()
  expect(await copyLink('https://example.org/')).toBe('copied')
  expect(copy).toHaveBeenCalledOnce()
})
