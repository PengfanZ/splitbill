import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { IDENTITY_KEY } from '../src/data/identity'
import { STORAGE_KEY } from '../src/data/storage'
import { CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID } from '../src/features/changelog/changelog'

export const RATES_URL = 'https://api.frankfurter.dev/**'
export const RATES = { JPY: 161.74, EUR: 0.93472, CNY: 7.02 }

/** Answers like the rate service, and counts the requests. */
export async function serveRates(context: BrowserContext, rates: Record<string, number> = RATES, base = 'USD') {
  const requests: string[] = []
  await context.route(RATES_URL, route => {
    requests.push(route.request().url())
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: Object.entries(rates).map(([quote, rate]) => ({ date: '2026-12-22', base, quote, rate })),
    })
  })
  return requests
}

export async function startAs(context: BrowserContext, locale: 'en' | 'zh-CN', state?: object) {
  await context.addInitScript(({ keys, language, seenId, saved }) => {
    if (localStorage.getItem(keys.identity)) return
    localStorage.setItem(keys.identity, JSON.stringify({ id: 'me', name: 'Alex', initials: 'A', color: '#ead1b9' }))
    localStorage.setItem(keys.seen, seenId)
    localStorage.setItem('tally:locale:v1', language)
    if (saved) localStorage.setItem(keys.storage, JSON.stringify(saved))
  }, { keys: { identity: IDENTITY_KEY, seen: CHANGELOG_SEEN_STORAGE_KEY, storage: STORAGE_KEY }, language: locale, seenId: LATEST_CHANGELOG_ID, saved: state })
}

export async function expectOnScreen(page: Page, element: Locator) {
  const { width, height } = page.viewportSize()!
  const bounds = (await element.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.y).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
}

export async function pick(page: Page, menu: RegExp, option: string) {
  await page.getByRole('button', { name: menu }).click()
  const popover = page.locator('.select-menu-popover')
  await expect(popover).toBeVisible()
  await expectOnScreen(page, popover)
  await popover.getByRole('option', { name: option }).click()
  await expect(popover).toHaveCount(0)
}

export async function addExpense(page: Page, title: string, amount: string, currency: string, payer?: string) {
  await page.getByRole('button', { name: 'Add expense' }).first().click()
  await page.getByLabel('Description').fill(title)
  await page.getByLabel('Amount', { exact: true }).fill(amount)
  await pick(page, /^Currency, /, currency)
  if (payer) {
    await page.getByRole('button', { name: /^Paid by / }).click()
    await pick(page, /^Paid by$/, payer)
  }
}
