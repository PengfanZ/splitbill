import { expect, test } from '@playwright/test'
import { expectPhoneSizedFields } from '../e2e/textFields'

test('opens the bundled app and saves a shared expense without a network backend', async ({ page, baseURL }) => {
  const errors: string[] = []
  const external: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === new URL(baseURL!).origin) return route.continue()
    external.push(url.origin)
    return route.abort()
  })

  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-platform', 'ios')
  await expect(page.locator('link[rel=manifest], script[src*="registerSW"]')).toHaveCount(0)
  await page.getByLabel('Display name').fill('Alex')
  await expectPhoneSizedFields(page, 1)
  await expect(page.getByText('Stored only in this app')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator('.about-guides')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Join from a link' })).toBeHidden()
  await page.getByRole('button', { name: 'Create an activity' }).click()
  await page.getByLabel('Activity name').fill('Weekend')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).click()
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByLabel('Description').fill('Dinner')
  // Approximate the smaller web view after the native keyboard appears.
  await page.setViewportSize({ width: 390, height: 465 })
  await page.getByLabel('Amount', { exact: true }).fill('42')
  await expect(page.locator('.modal-body')).toHaveCSS('scroll-padding-bottom', '72px')
  const save = page.getByRole('button', { name: 'Save expense' })
  await expect(save).toBeInViewport({ ratio: 1 })
  await save.click()
  await page.setViewportSize({ width: 390, height: 844 })
  const dinner = page.getByRole('button', { name: 'Edit Dinner' })
  await expect(dinner).toBeVisible()
  await page.reload()
  await expect(dinner).toBeVisible()
  await page.getByRole('tab', { name: 'Balances' }).click()
  await expect(page.getByText('Maya', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/\$21\.00/).first()).toBeVisible()
  expect(external).toEqual([])
  expect(errors).toEqual([])
})
