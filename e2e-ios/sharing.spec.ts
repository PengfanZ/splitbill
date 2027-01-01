import { expect, test } from '@playwright/test'
import { simulateFile } from './bridge'

test('uses the iPhone sheet for a single image or CSV, with cancellation and retry', async ({ page }) => {
  const file = await simulateFile(page)
  await page.goto('./')
  await page.getByLabel('Display name').fill('Alex')
  await page.getByRole('button', { name: 'Continue' }).tap()
  await page.getByRole('button', { name: 'Create an activity' }).tap()
  await page.getByLabel('Activity name').fill('Weekend')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).tap()
  await page.getByRole('button', { name: 'Add expense' }).tap()
  await page.getByLabel('Description').fill('Dinner')
  await page.getByLabel('Amount', { exact: true }).fill('42')
  await page.getByRole('button', { name: 'Save expense' }).tap()
  const share = page.getByRole('button', { name: 'Share', exact: true })
  await share.tap()
  await expect(page.getByRole('button', { name: 'Start live activity' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Export share image/ }).tap()
  await expect(page.getByText('PNG summary shared.')).toBeVisible()
  expect(file.shared[0].method).toBe('sharePNG')
  expect(Object.keys(file.shared[0].options)).toEqual(['base64'])
  expect(Buffer.from(file.shared[0].options.base64, 'base64').subarray(1, 4).toString()).toBe('PNG')
  await share.tap()
  await page.getByRole('button', { name: /^Export CSV data/ }).tap()
  const save = page.getByRole('button', { name: 'Save or share CSV' })
  file.cancelled = true
  await save.tap()
  await expect.poll(() => file.shared.length).toBe(2)
  await expect(save).toBeEnabled()
  file.cancelled = false
  file.failShare = true
  await save.tap()
  await expect(page.getByRole('alert')).toBeVisible()
  file.failShare = false
  await save.tap()
  await expect(save).toBeHidden()
  expect(file.shared[3].method).toBe('shareCSV')
  expect(file.shared[3].options.csv).toContain('Dinner')
  expect(file.shared[3].options.filename).toMatch(/^tally-weekend-.*\.csv$/)
})
