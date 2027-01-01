import { test, expect } from '@playwright/test'

test('the keyboard and rotation leave the expense intact and Save reachable', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('Display name').fill('Alex')
  await page.getByRole('button', { name: 'Continue' }).tap()
  await page.getByRole('button', { name: 'Create an activity' }).tap()
  await page.getByLabel('Activity name').fill('Weekend')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).tap()
  await page.getByRole('button', { name: 'Add expense' }).tap()
  const description = page.getByLabel('Description')
  const amount = page.getByLabel('Amount', { exact: true })
  const save = page.getByRole('button', { name: 'Save expense' })
  await description.fill('Dinner')
  await amount.fill('42.50')

  for (const viewport of [{ width: 375, height: 420 }, { width: 844, height: 390 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await expect(description).toHaveValue('Dinner')
    await expect(amount).toHaveValue('42.50')
    await expect(save).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
  }

  await save.tap()
  await expect(page.getByRole('button', { name: 'Edit Dinner' })).toBeVisible()
  await page.getByRole('tab', { name: 'Balances' }).tap()
  await expect(page.getByText(/\$21\.25/).first()).toBeVisible()
})
