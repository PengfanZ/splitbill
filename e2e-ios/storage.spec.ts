import { expect, test } from '@playwright/test'
import { simulateFile } from './bridge'

test('keeps a saved expense after clearing WebKit and restarting', async ({ page }) => {
  const file = await simulateFile(page)
  await page.goto('./')
  await page.getByLabel('Display name').fill('Alex')
  await page.getByRole('button', { name: 'Continue' }).tap()
  await page.getByRole('button', { name: 'Create an activity' }).tap()
  await page.getByLabel('Activity name').fill('Weekend')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).tap()
  await expect.poll(() => file.contents).toContain('Weekend')
  file.full = true
  await page.getByRole('button', { name: 'Add expense' }).tap()
  await page.getByLabel('Description').fill('Dinner')
  await page.getByLabel('Amount', { exact: true }).fill('42')
  await page.getByRole('button', { name: 'Save expense' }).tap()
  await expect(page.getByRole('alert')).toContainText('Keep Tally open')
  file.full = false
  await page.getByRole('button', { name: 'Retry' }).tap()
  await expect(page.getByRole('alert')).toBeHidden()
  expect(file.contents).toContain('Dinner')
  await page.evaluate(() => localStorage.clear())
  file.locked = true
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Unable to open')
  await expect(page.getByLabel('Display name')).toHaveCount(0)
  file.locked = false
  await page.getByRole('button', { name: 'Retry' }).tap()
  const expense = page.getByRole('button', { name: 'Edit Dinner' })
  await expect(expense).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/\$21\.00/).first()).toBeVisible()
  await expense.tap()
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('42')
})
