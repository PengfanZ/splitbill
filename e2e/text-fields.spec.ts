import { expect, test, type Page } from '@playwright/test'
import { pick, RATES_URL, startAs } from './currencyHelpers'
import { expectPhoneSizedFields } from './textFields'

const alex = { id: 'me', name: 'Alex', initials: 'A', color: '#ead1b9' }
const trip = {
  groups: [{ id: 'trip', name: 'Tokyo trip', emoji: '✈️', memberIds: ['me', 'maya'], currency: 'USD' }],
  friends: [{ id: 'maya', name: 'Maya', initials: 'M', color: '#d6e6de' }],
  expenses: [{ id: 'hotel', groupId: 'trip', title: 'Hotel', amount: 2469.12, payerId: 'me', splitMethod: 'exact', shares: { me: 1234.56, maya: 1234.56 }, createdAt: '2026-12-20T12:00:00.000Z' }],
  selectedGroupId: 'trip',
}

const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()

// The second size is a phone on its side, where swiping works too.
for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test.describe(`text fields at ${viewport.width} pixels wide`, () => {
    test.use({ viewport })

    test('are big enough for the first visit', async ({ page }) => {
      await page.goto('./')
      await page.getByLabel('Display name').fill(alex.name)
      await expect(page.getByRole('dialog')).toBeVisible()
      await expectPhoneSizedFields(page, viewport.width > 720 ? 2 : 1)
      await page.getByRole('button', { name: 'Continue' }).click()
      await page.getByRole('button', { name: 'Create an activity' }).click()
      await expectPhoneSizedFields(page, viewport.width > 720 ? 3 : 2)
    })

    test('are big enough in every form of an activity', async ({ context, page }) => {
      // Without a rate from the service, people type their own.
      await context.route(RATES_URL, route => route.abort())
      await startAs(context, 'en', trip)
      await page.goto('./')
      // Search has its own button on narrow phones, and is always open on wider ones.
      const search = viewport.width > 720 ? 1 : 0
      if (!search) {
        await page.getByRole('button', { name: 'Open expense search' }).click()
        await expectPhoneSizedFields(page, 1)
        await page.getByRole('button', { name: 'Close expense search' }).click()
      }

      await page.getByRole('button', { name: 'Edit Hotel' }).click()
      await expect(page.getByLabel('Maya share')).toHaveValue('1234.56')
      await expectPhoneSizedFields(page, search + 5)
      await close(page)

      await page.getByRole('button', { name: 'Add expense' }).first().click()
      await page.getByLabel('Amount', { exact: true }).fill('9600')
      await pick(page, /^Currency, /, 'Japanese yen')
      await expect(page.getByText('Couldn’t get the exchange rate')).toBeVisible()
      await page.locator('.rate-field input').fill('161.7425')
      await expectPhoneSizedFields(page, search + 4)
      await close(page)

      await page.getByRole('button', { name: 'Add friend' }).first().click()
      await expectPhoneSizedFields(page, search + 1)
      await close(page)

      await page.getByRole('button', { name: 'Activity options' }).click()
      await page.getByRole('button', { name: 'Manage categories' }).click()
      await page.getByRole('button', { name: 'Create category' }).click()
      await expectPhoneSizedFields(page, search + 1)
      await close(page)

      await page.getByRole('button', { name: /Settle up/ }).first().click()
      await expect(page.getByLabel('Payment amount')).toBeVisible()
      await expectPhoneSizedFields(page, search + 2)
      await close(page)

      for (const [entry, dialog] of [['Join activity', 'Join a shared activity'], ['Send feedback', /./]] as const) {
        await page.getByRole('button', { name: 'Open navigation' }).click()
        await page.getByRole('button', { name: entry }).click()
        await expect(page.getByRole('dialog', { name: dialog })).toBeVisible()
        await expectPhoneSizedFields(page, search + 1)
        await close(page)
      }
    })
  })
}
