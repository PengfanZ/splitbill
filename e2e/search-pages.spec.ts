import { expect, test } from '@playwright/test'

const pages = [
  ['split-trip-expenses/', 'Split trip expenses with friends'],
  ['split-restaurant-bill/', 'Split a restaurant bill by item'],
  ['split-bills-with-roommates/', 'Split rent and bills with roommates'],
  ['zh/', '免费在线 AA 分账工具'],
] as const

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const [path, heading] of pages) {
    test(`${path} reads in full and fits a phone`, async ({ page }) => {
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        const response = await page.goto(path)
        expect(response?.status()).toBe(200)
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
        await expect(page.locator('.results li').first()).toBeVisible()
        const overflow = await page.locator('body').evaluate(body => body.ownerDocument.documentElement.scrollWidth - body.ownerDocument.documentElement.clientWidth)
        expect(overflow).toBe(0)
      }
    })
  }
})

test('someone who already uses Tally can open a guide and come back', async ({ page }) => {
  const problems: string[] = []
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  await page.goto('./')
  // From here on Tally answers page loads itself, so it keeps working offline.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }))
  })

  for (const [path, heading] of pages) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  }
  expect(problems.filter(problem => problem.includes('Content Security Policy'))).toEqual([])

  await page.getByRole('link', { name: '打开 Tally' }).first().click()
  await expect(page).toHaveURL(/\/splitbill\/$/)
  await expect(page.getByLabel('Display name')).toBeVisible()

  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByLabel('Display name')).toBeVisible()
})
