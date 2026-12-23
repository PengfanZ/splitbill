import { expect, test, type Page } from '@playwright/test'
import { STORAGE_KEY } from '../src/data/storage'
import { addExpense, expectOnScreen, pick, RATES, RATES_URL, serveRates, startAs } from './currencyHelpers'

const CAPTURE_DIR = process.env.TALLY_CAPTURE_CURRENCY_UX

/** Maya paid ¥16,174 for both, so Alex owes $50. */
const tokyo = {
  groups: [{ id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD', rates: { base: 'USD', setAt: '2026-12-20T00:00:00.000Z', values: RATES } }],
  friends: [{ id: 'maya', name: 'Maya', initials: 'M', color: '#d6e8dc' }],
  selectedGroupId: 'trip',
  expenses: [{
    id: 'ramen', groupId: 'trip', title: 'Ramen', amount: 100, payerId: 'maya', splitMethod: 'equal', shares: { me: 50, maya: 50 }, createdAt: '2026-12-20T03:00:00.000Z',
    original: { currency: 'JPY', amount: 16174, shares: { me: 8087, maya: 8087 }, savedAt: '2026-12-20T03:00:00.000Z' },
  }],
}

async function capture(page: Page, name: string) {
  if (CAPTURE_DIR) await page.screenshot({ path: `${CAPTURE_DIR}/${name}-${page.viewportSize()!.width}.png`, animations: 'disabled' })
}

/** Nothing is wider than the page, or than the open dialog. */
async function expectNothingCutOff(page: Page) {
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('[role="dialog"]')].every(element => element.scrollWidth <= element.clientWidth + 1))).toBe(true)
}

/** The whole amount is visible beside its currency. */
async function expectAmountReadable(page: Page) {
  const amount = page.locator('.modal-amount input')
  const hidden = await amount.evaluate((input: HTMLInputElement) => {
    const field = input.closest('.modal-amount')!.getBoundingClientRect()
    const own = input.getBoundingClientRect()
    return { cutOff: input.scrollWidth - input.clientWidth, outside: own.right - field.right }
  })
  expect(hidden.cutOff).toBeLessThanOrEqual(1)
  expect(hidden.outside).toBeLessThanOrEqual(1)
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`at ${viewport.width} pixels wide`, () => {
    test.use({ viewport })

    test('a trip in yen and euros goes from creation to settled', async ({ context, page }) => {
      const requests = await serveRates(context)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await startAs(context, 'en')
      await page.goto('./')
      await page.getByRole('button', { name: 'Create an activity' }).click()
      await page.getByLabel('Activity name').fill('Tokyo trip')
      await page.getByLabel(/Add friends/).fill('Maya')
      await page.getByRole('button', { name: 'Create activity' }).click()
      const summary = page.locator('.balance-card')

      await addExpense(page, 'Ramen', '16174', 'Japanese yen', 'Maya')
      await expect(page.getByText('= $100.00')).toBeVisible()
      await expectAmountReadable(page)
      await expectNothingCutOff(page)
      await capture(page, 'add-expense')
      await page.getByRole('button', { name: 'Save expense' }).click()
      await expect(page.locator('.expense-amount b')).toHaveText('¥16,174')
      await expect(summary).toContainText('$50.00')

      // The rates are the activity's own now, so another currency needs no request.
      await addExpense(page, 'Museum', '46.74', 'Euro')
      await expect(page.getByText('= $50.00')).toBeVisible()
      await page.getByRole('button', { name: 'Save expense' }).click()
      await expect(page.locator('.expense-amount b')).toHaveText(['€46.74', '¥16,174'])
      await expect(summary).toContainText('$25.00')
      expect(requests).toHaveLength(1)
      expect(new URL(requests[0]).searchParams.get('base')).toBe('USD')

      await pick(page, /^See amounts in /, 'Euro')
      await expect(summary).toContainText('€23.37')
      await expect(page.locator('.expense-amount b')).toHaveText(['€46.74', '¥16,174'])
      await expectNothingCutOff(page)
      await capture(page, 'dashboard')
      await page.reload()
      await expect(summary).toContainText('€23.37')

      await page.getByRole('button', { name: 'Activity options' }).click()
      const options = page.getByRole('dialog', { name: 'Activity options' })
      await expect(options.getByText(/^This can’t change while entries use other currencies/)).toBeVisible()
      await expect(options.getByRole('button', { name: 'Activity currency, USD' })).toHaveCount(0)
      const yenRate = options.getByLabel(/Japanese yen/)
      await yenRate.fill('100')
      await expect(options.getByText('Saving recalculates 1 entry and everyone’s balances.')).toBeVisible()
      await expectNothingCutOff(page)
      await capture(page, 'rates')
      await options.getByRole('button', { name: 'Save rates' }).click()
      // Ramen is $161.74 now, so Alex owes $80.87 - $25.00 = $55.87.
      await expect(summary).toContainText('€52.22')
      if (await options.count()) await page.keyboard.press('Escape')

      // On phones the button is in the balance card; on wider screens it is beside the debt.
      await page.locator('.balance-card-settle, .settle-up-button').filter({ visible: true }).first().click()
      const settle = page.getByRole('dialog', { name: 'Record a settlement' })
      await expect(settle.getByLabel('Payment amount')).toHaveValue('52.22')
      await pick(page, /^Currency, /, 'Japanese yen')
      await expect(settle.getByLabel('Payment amount')).toHaveValue('5587')
      await expect(settle.getByRole('status')).toContainText('This settles it in full')
      await expectAmountReadable(page)
      await expectNothingCutOff(page)
      await capture(page, 'settle-up')
      await settle.getByRole('button', { name: 'Record payment' }).click()
      await expect(settle).toHaveCount(0)
      await expect(summary).toContainText('€0.00')
      await expect(page.locator('.settle-up-button')).toHaveCount(0)
      expect(requests).toHaveLength(1)
      expect(errors).toEqual([])
    })

    test('enters a rate by hand while offline', async ({ context, page }) => {
      await context.route(RATES_URL, route => route.abort('internetdisconnected'))
      await startAs(context, 'en', { ...tokyo, groups: [{ ...tokyo.groups[0], rates: undefined }], expenses: [] })
      await page.goto('./')
      await addExpense(page, 'Taxi', '4800', 'Japanese yen')
      await expect(page.getByText('Couldn’t get the exchange rate')).toBeVisible()
      const save = page.getByRole('button', { name: 'Save expense' })
      await expect(save).toBeDisabled()
      await expectAmountReadable(page)
      await expectNothingCutOff(page)
      await capture(page, 'offline')
      await page.getByLabel(/Rate for this activity/).fill('160')
      await expect(page.getByText('= $30.00')).toBeVisible()
      await save.click()
      await expect(page.locator('.expense-amount b')).toHaveText('¥4,800')
      await expect(page.locator('.balance-card')).toContainText('$15.00')
    })

    test('keeps every currency menu on screen in the dark theme and in Chinese', async ({ context, page }) => {
      await serveRates(context)
      await startAs(context, 'zh-CN', tokyo)
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('./')
      const popover = page.locator('.select-menu-popover')
      await page.getByRole('button', { name: /显示金额。更改货币$/ }).click()
      await expectOnScreen(page, popover)
      await capture(page, 'view-menu-zh-dark')
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: '添加支出' }).first().click()
      await page.getByRole('button', { name: /^货币：/ }).click()
      await expectOnScreen(page, popover)
      await popover.getByRole('option', { name: '人民币' }).click()
      await page.getByLabel('金额', { exact: true }).fill('70.2')
      await expect(page.getByText('= $10.00')).toBeVisible()
      await expectAmountReadable(page)
      await expectNothingCutOff(page)
      await capture(page, 'add-expense-zh-dark')
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: '活动选项' }).click()
      await expect(page.getByRole('button', { name: '保存汇率' })).toBeVisible()
      await expectNothingCutOff(page)
      await capture(page, 'rates-zh-dark')
    })

    test('a trip in one currency asks for no rates and shows no currency switch', async ({ context, page }) => {
      const requests = await serveRates(context)
      await startAs(context, 'en', { ...tokyo, groups: [{ ...tokyo.groups[0], rates: undefined }], expenses: [] })
      await page.goto('./')
      await page.getByRole('button', { name: 'Add expense' }).first().click()
      await page.getByLabel('Description').fill('Hotel')
      await page.getByLabel('Amount', { exact: true }).fill('120')
      await expectAmountReadable(page)
      await capture(page, 'one-currency-add')
      await page.getByRole('button', { name: 'Save expense' }).click()
      await expect(page.locator('.expense-amount b')).toHaveText('$120.00')
      await expect(page.getByRole('button', { name: /^See amounts in / })).toHaveCount(0)
      await capture(page, 'one-currency-dashboard')
      await page.getByRole('button', { name: 'Activity options' }).click()
      const options = page.getByRole('dialog', { name: 'Activity options' })
      await expect(options.getByRole('button', { name: 'Activity currency, USD' })).toBeEnabled()
      await expect(options.getByText('Exchange rates')).toHaveCount(0)
      const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY)
      expect(saved.groups[0]).not.toHaveProperty('rates')
      expect(saved.expenses[0]).not.toHaveProperty('original')
      expect(requests).toEqual([])
    })
  })
}
