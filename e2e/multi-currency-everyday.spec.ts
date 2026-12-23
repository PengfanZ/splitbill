import { expect, test, type Page } from '@playwright/test'
import { STORAGE_KEY } from '../src/data/storage'
import { addExpense, pick, serveRates, startAs } from './currencyHelpers'

/*
 * Everyday uses, entered through the real forms. The expected amounts were worked out by hand from what was typed and
 * these rates, not with Tally's own functions. At them, €220 is $235.37, whose half converts back to €109.99.
 */
const RATES = { EUR: 0.93468, JPY: 161.73 }
const PEOPLE = [
  { id: 'maya', name: 'Maya', initials: 'M', color: '#d6e8dc' },
  { id: 'leo', name: 'Leo', initials: 'L', color: '#d9e2f2' },
  { id: 'ken', name: 'Ken', initials: 'K', color: '#f2e2d9' },
]
const tripWith = (friends: number, currency = 'USD') => ({
  groups: [{ id: 'trip', name: 'Trip', emoji: '✈', memberIds: ['me', ...PEOPLE.slice(0, friends).map(person => person.id)], currency }],
  friends: PEOPLE.slice(0, friends), selectedGroupId: 'trip', expenses: [],
})

const saveExpense = (page: Page) => page.getByRole('button', { name: /^Save (expense|changes)$/ }).click()
const seeIn = (page: Page, currency: string) => pick(page, /^See amounts in /, currency)
const balanceCard = (page: Page) => page.locator('.balance-card')
const settleDialog = (page: Page) => page.getByRole('dialog', { name: 'Record a settlement' })
/** Alex first, then friends in the order above, with + or − signs. */
const everyone = (page: Page) => page.locator('.member-balance').allInnerTexts()
const number = (text: string) => Number(text.replace('−', '-').replace(/[^\d.-]/g, ''))
const suggested = async (page: Page) => (await page.locator('.settlement-row').allInnerTexts()).map(text => text.replace(/\s+/g, ' ').replace(' Suggested payment', '').replace(' Settle up', ''))

async function add(page: Page, title: string, amount: string, currency: string, payer?: string, shares?: Record<string, string>) {
  await addExpense(page, title, amount, currency, payer)
  if (shares) {
    // Choosing who paid opens the split already.
    if (!payer) await page.getByRole('button', { name: /^Split / }).click()
    await pick(page, /^Split method$/, 'Exact amounts')
    for (const [name, share] of Object.entries(shares)) await page.getByLabel(`${name} share`).fill(share)
  }
  await saveExpense(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function openSettleUp(page: Page) {
  await page.locator('.balance-card-settle, .settle-up-button').filter({ visible: true }).first().click()
  return settleDialog(page)
}

async function recordPayment(page: Page) {
  await settleDialog(page).getByRole('button', { name: 'Record payment' }).click()
  await expect(settleDialog(page)).toHaveCount(0)
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`sharing €220 at ${viewport.width} pixels wide`, () => {
    test.use({ viewport })

    test('half is €110 to see and to pay back, and nothing is left in either currency', async ({ context, page }) => {
      await serveRates(context, RATES)
      await startAs(context, 'en', tripWith(1))
      await page.goto('./')
      await add(page, 'Dinner', '220', 'Euro')
      await expect(balanceCard(page)).toContainText(/Alex is owed\s*\$117\.6[89]/)

      // From the main currency, paying back in euros.
      const settle = await openSettleUp(page)
      await pick(page, /^Currency, /, 'Euro')
      await expect(settle.getByLabel('Payment amount')).toHaveValue('110.00')
      await expect(settle.getByRole('status')).toContainText('This settles it in full')
      await page.keyboard.press('Escape')

      await seeIn(page, 'Euro')
      await expect(balanceCard(page)).toContainText(/Alex is owed\s*€110\.00/)
      await expect(balanceCard(page)).toContainText(/Total spent\s*€220\.00/)
      await expect(page.locator('body')).not.toContainText('109.99')
      await expect((await openSettleUp(page)).getByLabel('Payment amount')).toHaveValue('110.00')
      await recordPayment(page)
      await expect(balanceCard(page)).toContainText('€0.00')
      await seeIn(page, 'US dollar')
      await expect(balanceCard(page)).toContainText('$0.00')
      await expect(page.locator('.settle-up-button, .balance-card-settle').filter({ visible: true })).toHaveCount(0)
    })
  })
}

test.describe('everyday uses', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('a debt in euros paid in dollars leaves nothing behind, and comes back when the payment is deleted', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    await add(page, 'Dinner', '220', 'Euro', 'Maya')
    await seeIn(page, 'Euro')
    const settle = await openSettleUp(page)
    await pick(page, /^Currency, /, 'US dollar')
    await expect(settle.getByLabel('Payment amount')).toHaveValue(/^117\.6[89]$/)
    await recordPayment(page)
    expect(await everyone(page)).toEqual(['€0.00', '€0.00'])

    await add(page, 'Coffee', '20', 'Euro')
    expect(await everyone(page)).toEqual(['+€10.00', '−€10.00'])

    await page.getByRole('button', { name: /^Delete .*payment/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await everyone(page)).toEqual(['−€100.00', '+€100.00'])
  })

  test('part of a debt is paid in euros and the rest in dollars', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    await add(page, 'Dinner', '220', 'Euro', 'Maya')
    await seeIn(page, 'Euro')
    const settle = await openSettleUp(page)
    await settle.getByLabel('Payment amount').fill('60')
    await expect(settle.getByText('= $64.19')).toBeVisible()
    await recordPayment(page)
    expect(await everyone(page)).toEqual(['−€50.00', '+€50.00'])
    expect(await suggested(page)).toEqual(['A Alex owes Maya €50.00'])
    await seeIn(page, 'US dollar')
    await expect(balanceCard(page)).toContainText(/Alex owes\s*\$53\.(49|50)/)
    await openSettleUp(page)
    await recordPayment(page)
    expect(await everyone(page)).toEqual(['$0.00', '$0.00'])
    await seeIn(page, 'Euro')
    expect(await everyone(page)).toEqual(['€0.00', '€0.00'])
  })

  test('three people spend in three currencies', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(2))
    await page.goto('./')
    await add(page, 'Dinner', '100', 'Euro')
    await add(page, 'Ramen', '9000', 'Japanese yen', 'Maya')
    await add(page, 'Tickets', '60', 'US dollar', 'Leo', { Alex: '10', Maya: '20', Leo: '30' })
    await seeIn(page, 'Euro')
    const [alex, maya, leo] = (await everyone(page)).map(number)
    // Alex: €100 - €33.33 - ($18.55 + $10.00) = €39.985, or a cent less with the odd cent of the €100, which can be
    // anyone's. Rounded alone, the three are a cent short of zero, and Alex is the closest to rounding up.
    expect([39.98, 39.99]).toContain(alex)
    expect([-17.35, -17.36]).toContain(maya)
    expect([-22.63, -22.64]).toContain(leo)
    expect(Math.abs(alex + maya + leo)).toBeLessThan(0.001)
    expect((await suggested(page)).map(number).sort()).toEqual([-maya, -leo].sort())
    await expect(balanceCard(page)).toContainText(/Total spent\s*€208\.10/)
    await seeIn(page, 'Japanese yen')
    await expect(balanceCard(page)).toContainText(/Total spent\s*¥36,007/)
    await expect(page.locator('.expense-amount b')).toHaveText(['$60.00', '¥9,000', '€100.00'])

    // Everyone pays in the currency on screen.
    while (await page.locator('.settle-up-button').count()) {
      await page.locator('.settle-up-button').first().click()
      await recordPayment(page)
    }
    expect(await everyone(page)).toEqual(['¥0', '¥0', '¥0'])
    await seeIn(page, 'US dollar')
    expect(await everyone(page)).toEqual(['$0.00', '$0.00', '$0.00'])
  })

  test('four people split yen equally and by exact amounts', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(3))
    await page.goto('./')
    await add(page, 'Hotel', '10000', 'Japanese yen')
    await add(page, 'Dinner', '7600', 'Japanese yen', 'Maya', { Alex: '1000', Leo: '2600', Ken: '4000' })
    await seeIn(page, 'Japanese yen')
    expect(await everyone(page)).toEqual(['+¥6,500', '+¥5,100', '−¥5,100', '−¥6,500'])
    await expect(page.locator('.expense-share')).toHaveText(['Alex owes ¥1,000', 'Alex lent ¥7,500'])
    const payments = (await suggested(page)).map(number)
    expect(payments.reduce((sum, amount) => sum + amount, 0)).toBe(11600)
    await page.getByRole('tab', { name: 'Categories' }).click()
    await expect(page.locator('.category-summary')).toContainText(/1 expense¥10,000.*1 expense¥7,600/)
  })

  test('friends who take turns paying €15 are settled', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    for (const payer of [undefined, 'Maya', undefined, 'Maya']) await add(page, 'Coffee', '15', 'Euro', payer)
    await seeIn(page, 'Euro')
    expect(await everyone(page)).toEqual(['€0.00', '€0.00'])
    await expect(balanceCard(page)).toContainText('Alex balance')
    await expect(page.locator('.settle-up-button')).toHaveCount(0)
  })

  test('an expense is renamed, changed and moved to the main currency', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    await add(page, 'Dinner', '220', 'Euro')
    await seeIn(page, 'Euro')
    const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).expenses[0], STORAGE_KEY)
    const before = await stored()

    await page.getByRole('button', { name: 'Edit Dinner' }).click()
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('220')
    await page.getByLabel('Description').fill('Late dinner')
    await saveExpense(page)
    await expect(page.locator('.expense-entry')).toContainText('Late dinner')
    const { amount, shares, original } = await stored()
    expect({ amount, shares, typed: original.amount }).toEqual({ amount: before.amount, shares: before.shares, typed: 220 })
    expect(await everyone(page)).toEqual(['+€110.00', '−€110.00'])

    await page.getByRole('button', { name: 'Edit Late dinner' }).click()
    await page.getByLabel('Amount', { exact: true }).fill('200')
    await saveExpense(page)
    await expect(page.locator('.expense-amount b')).toHaveText('€200.00')
    expect(await everyone(page)).toEqual(['+€100.00', '−€100.00'])

    await page.getByRole('button', { name: 'Edit Late dinner' }).click()
    await pick(page, /^Currency, /, 'US dollar')
    await saveExpense(page)
    await expect(page.locator('.expense-amount b')).toHaveText('$200.00')
    expect(await everyone(page)).toEqual(['+$100.00', '−$100.00'])
    await expect(page.getByRole('button', { name: /^See amounts in / })).toHaveCount(0)
    expect(await stored()).not.toHaveProperty('original')
  })

  test('a new rate changes dollars, never what was typed in euros', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    await add(page, 'Dinner', '220', 'Euro')
    await seeIn(page, 'Euro')
    await page.getByRole('button', { name: 'Activity options' }).click()
    const options = page.getByRole('dialog', { name: 'Activity options' })
    await options.getByLabel(/Euro/).fill('1.1')
    await options.getByRole('button', { name: 'Save rates' }).click()
    await expect(options).toHaveCount(0)
    expect(await everyone(page)).toEqual(['+€110.00', '−€110.00'])
    await expect((await openSettleUp(page)).getByLabel('Payment amount')).toHaveValue('110.00')
    await page.keyboard.press('Escape')
    await seeIn(page, 'US dollar')
    expect(await everyone(page)).toEqual(['+$121.00', '−$121.00'])
  })

  test('works the same when the main currency is yuan', async ({ context, page }) => {
    await serveRates(context, { JPY: 22.41, USD: 0.1424 }, 'CNY')
    await startAs(context, 'en', tripWith(1, 'CNY'))
    await page.goto('./')
    await add(page, 'Ramen', '5000', 'Japanese yen')
    await expect(balanceCard(page)).toContainText(/Alex is owed\s*¥111\.5[56]/)
    await expect(page.locator('.expense-amount b')).toHaveText('¥5,000 JPY')
    await seeIn(page, 'Japanese yen')
    expect(await everyone(page)).toEqual(['+¥2,500', '−¥2,500'])
    await expect((await openSettleUp(page)).getByLabel('Payment amount')).toHaveValue('2500')
    await recordPayment(page)
    expect(await everyone(page)).toEqual(['¥0', '¥0'])
  })

  test('a debt in dollars is the first thing paid in euros', async ({ context, page }) => {
    await serveRates(context, RATES)
    await startAs(context, 'en', tripWith(1))
    await page.goto('./')
    await add(page, 'Hotel', '100', 'US dollar', 'Maya')
    await expect(page.getByRole('button', { name: /^See amounts in / })).toHaveCount(0)
    const settle = await openSettleUp(page)
    await pick(page, /^Currency, /, 'Euro')
    await expect(settle.getByLabel('Payment amount')).toHaveValue('46.73')
    await recordPayment(page)
    expect(await everyone(page)).toEqual(['$0.00', '$0.00'])
    await seeIn(page, 'Euro')
    expect(await everyone(page)).toEqual(['€0.00', '€0.00'])
    await expect(balanceCard(page)).toContainText(/Total spent\s*€93\.47/)
  })
})
