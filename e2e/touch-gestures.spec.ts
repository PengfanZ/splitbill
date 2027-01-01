import { expect, test, type Locator, type Page } from '@playwright/test'
import { IDENTITY_KEY } from '../src/data/identity'
import { STORAGE_KEY } from '../src/data/storage'
import { CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID } from '../src/features/changelog/changelog'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const TOP_BAR = 66

async function openTrip(page: Page, expenseCount: number) {
  await page.addInitScript(({ identityKey, storageKey, seenKey, seenId, count }) => {
    localStorage.setItem(identityKey, JSON.stringify({ id: 'me', name: 'Maya', initials: 'M', color: '#ead1b9' }))
    localStorage.setItem(seenKey, seenId)
    localStorage.setItem('tally:locale:v1', 'en')
    localStorage.setItem(storageKey, JSON.stringify({
      groups: [{ id: 'trip', name: 'Hawaii Trip', emoji: '✈️', memberIds: ['me', 'jin'], currency: 'USD' }],
      friends: [{ id: 'jin', name: 'Jin', initials: 'J', color: '#d6e6de' }],
      expenses: Array.from({ length: count }, (_, index) => ({
        id: `expense-${index}`, groupId: 'trip', title: `Expense ${index}`, amount: 20, payerId: 'me', splitMethod: 'equal',
        shares: { me: 10, jin: 10 }, createdAt: new Date(Date.UTC(2026, 11, 20, 12, 0, -index)).toISOString(),
      })),
      selectedGroupId: 'trip',
    }))
  }, { identityKey: IDENTITY_KEY, storageKey: STORAGE_KEY, seenKey: CHANGELOG_SEEN_STORAGE_KEY, seenId: LATEST_CHANGELOG_ID, count: expenseCount })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Hawaii Trip' })).toBeVisible()
}

/** Drags a real finger across the screen. `during` runs before it lets go. */
async function drag(page: Page, from: [number, number], to: [number, number], during?: () => Promise<void>) {
  const browser = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Array<{ x: number; y: number }>) =>
    browser.send('Input.dispatchTouchEvent', { type, touchPoints })
  const steps = 12
  await send('touchStart', [{ x: from[0], y: from[1] }])
  for (let step = 1; step <= steps; step += 1) {
    await send('touchMove', [{ x: from[0] + (to[0] - from[0]) * step / steps, y: from[1] + (to[1] - from[1]) * step / steps }])
  }
  await during?.()
  await send('touchEnd', [])
  await browser.detach()
}

const swipeLeft = (page: Page, y = 600) => drag(page, [330, y], [130, y])
const swipeRight = (page: Page, y = 600) => drag(page, [60, y], [260, y])
const tab = (page: Page, name: string) => page.getByRole('tab', { name })
const list = (page: Page) => page.locator('.sidebar')
const left = async (locator: Locator) => (await locator.boundingBox())!.x

test('swiping moves between tabs, then opens and closes the activity list', async ({ page }) => {
  await openTrip(page, 6)

  await swipeLeft(page)
  await expect(tab(page, 'Balances')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
  await swipeLeft(page)
  await expect(tab(page, 'Categories')).toHaveAttribute('aria-selected', 'true')
  await swipeRight(page)
  await swipeRight(page)
  await expect(tab(page, 'Expenses')).toHaveAttribute('aria-selected', 'true')
  // Swiping across an expense must not open it, and a moving tab must not widen the page.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  expect(await left(list(page))).toBeLessThan(-280)

  await drag(page, [60, 600], [260, 600], async () => {
    // Part of the list is on screen while the finger is still down.
    expect(await left(list(page))).toBeGreaterThan(-200)
    expect(await left(list(page))).toBeLessThan(0)
  })
  await expect.poll(() => left(list(page))).toBe(0)
  await swipeLeft(page)
  await expect.poll(() => left(list(page))).toBeLessThan(-280)
  await expect(tab(page, 'Expenses')).toHaveAttribute('aria-selected', 'true')
})

test('scrolling and tapping expenses still work', async ({ page }) => {
  await openTrip(page, 40)

  await drag(page, [200, 700], [230, 300])
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  await expect(tab(page, 'Expenses')).toHaveAttribute('aria-selected', 'true')
  expect(await left(list(page))).toBeLessThan(-280)

  await page.getByRole('button', { name: 'Edit Expense 20' }).tap()
  const form = page.getByRole('dialog', { name: 'Edit expense' })
  await expect(form).toBeVisible()
  // A form holds what someone typed, so dragging it does nothing.
  const heading = (await form.getByRole('heading', { name: 'Edit expense' }).boundingBox())!
  await drag(page, [100, heading.y + 10], [100, heading.y + 500])
  await swipeRight(page, heading.y + 10)
  await expect(form).toBeVisible()
  expect(await left(list(page))).toBeLessThan(-280)
})

test('a swipe far down a long list shows the next tab from its top', async ({ page }) => {
  await openTrip(page, 60)
  await page.evaluate(() => window.scrollTo(0, 2500))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(2000)

  await swipeLeft(page)

  await expect(tab(page, 'Balances')).toHaveAttribute('aria-selected', 'true')
  const tabs = (await page.getByRole('tablist', { name: 'Activity view' }).boundingBox())!
  expect(tabs.y).toBeGreaterThanOrEqual(TOP_BAR)
  expect(tabs.y + tabs.height).toBeLessThan(844)
})

test('dragging the top of the Share sheet closes it', async ({ page }) => {
  await openTrip(page, 3)
  await page.getByRole('button', { name: 'Share', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'Share activity' })
  // The sheet slides in, and its height changes slightly once the web fonts arrive.
  await sheet.evaluate(element => Promise.all([document.fonts.ready, ...element.getAnimations().map(animation => animation.finished)]))
  const top = (await sheet.boundingBox())!.y

  // The grab bar, above the title, is part of what can be dragged.
  await drag(page, [195, top + 8], [195, top + 40])
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBe(top)

  await drag(page, [195, top + 8], [195, top + 350])
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Hawaii Trip' })).toBeVisible()
})
