import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { expectPhoneSizedFields } from '../e2e/textFields'

const aiPreviewURL = 'http://127.0.0.1:4184'

async function openReceiptFlow(page: Page, activityName: string) {
  await page.goto('./')
  await page.getByLabel('Display name').fill('Preview Tester')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Create an activity' }).click()
  await page.getByLabel('Activity name').fill(activityName)
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).click()
  await page.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Receipt' }).click()
  await expect(page.getByRole('heading', { name: 'Split a receipt' })).toBeVisible()
}

test.beforeEach(async ({ context }) => {
  await context.route(`${aiPreviewURL}/rest/v1/rpc/record_receipt_client_diagnostic`, route => route.fulfill({ status: 204, body: '' }))
  await context.route(`${aiPreviewURL}/rest/v1/rpc/record_analytics_event`, route => route.fulfill({
    status: 204,
    body: '',
  }))
})

test('explains a rejected AI draft without blaming the photo and allows a successful retry', async ({ page }) => {
  const diagnostics: Record<string, unknown>[] = []
  const runtimeErrors: string[] = []
  page.on('pageerror', error => runtimeErrors.push(error.message))
  await page.route(`${aiPreviewURL}/rest/v1/rpc/record_receipt_client_diagnostic`, route => {
    diagnostics.push(route.request().postDataJSON())
    return route.fulfill({ status: 204, body: '' })
  })
  await page.route(`${aiPreviewURL}/functions/v1/parse-receipt`, route => route.fulfill({
    status: 422, contentType: 'application/json',
    body: JSON.stringify({ code: 'invalid_model_response', message: 'Internal provider detail' }),
  }))
  await openReceiptFlow(page, 'Receipt error recovery')
  await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('The AI could not produce a reliable receipt draft. No expense was saved.')
  await expect(alert).not.toContainText('clearer photo')
  await expect(alert).not.toContainText('Internal provider detail')
  await expect(page.locator('.expense-amount b')).toHaveCount(0)
  await expect.poll(() => diagnostics.length).toBe(1)
  expect(diagnostics[0]).toMatchObject({ p_outcome: 'invalid-response', p_status: 422 })
  await expect(page).toHaveTitle(/Tally/)
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  await page.screenshot({ path: '/tmp/tally-receipt-model-error.png' })
  await alert.getByRole('button', { name: 'Choose another photo' }).click()
  await page.unroute(`${aiPreviewURL}/functions/v1/parse-receipt`)
  await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))
  await expect(page.getByText('Review the receipt')).toBeVisible()
  await expect(page.getByLabel('Ramen amount')).toHaveValue('20.00')
  expect(runtimeErrors).toEqual([])
})

test('scans, reviews, assigns, and saves a receipt on mobile', async ({ page }) => {
  const diagnostics: Record<string, unknown>[] = []
  let requestId: string | undefined
  page.on('request', request => {
    if (request.url().endsWith('/functions/v1/parse-receipt')) requestId = request.headers()['x-tally-request-id']
  })
  await page.route(`${aiPreviewURL}/rest/v1/rpc/record_receipt_client_diagnostic`, route => {
    diagnostics.push(route.request().postDataJSON())
    // A failed diagnostic sink must not break the successful receipt flow.
    return route.fulfill({ status: 503, body: '' })
  })
  const analytics: string[] = []
  await page.unroute(`${aiPreviewURL}/rest/v1/rpc/record_analytics_event`)
  await page.route(`${aiPreviewURL}/rest/v1/rpc/record_analytics_event`, route => {
    analytics.push(route.request().postDataJSON().p_event_name)
    return route.fulfill({ status: 204, body: '' })
  })

  await openReceiptFlow(page, 'Receipt preview dinner')
  await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))

  await expect(page.getByText('Review the receipt')).toBeVisible()
  await expect(page.getByLabel('How was Tally?')).toHaveCount(0)
  await expect.poll(() => diagnostics.length).toBe(1)
  expect(requestId).toMatch(/^[a-f0-9-]{36}$/)
  expect(diagnostics[0]).toEqual({ p_request_id: requestId, p_outcome: 'success', p_elapsed_ms: expect.any(Number), p_status: 200 })
  await expect(page.getByLabel('Ramen amount')).toHaveValue('20.00')
  await expectPhoneSizedFields(page, 7)
  await page.getByRole('button', { name: 'Assign dishes' }).click()
  await expect(page.getByText('Dish 1 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Assign Ramen to Preview Tester' }).click()
  await page.getByRole('button', { name: 'Next dish' }).click()
  await expect(page.getByText('Dish 2 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Assign Bao to Maya' }).click()
  await page.getByRole('button', { name: 'Review split' }).click()

  await expect(page.getByLabel('Expense name')).toHaveValue('Bao Button')
  await expectPhoneSizedFields(page, 2)
  await expect(page.getByText('$34.56')).toBeVisible()
  await page.getByRole('button', { name: 'Add receipt expense' }).click()
  await expect(page.getByText('Bao Button', { exact: true })).toBeVisible()
  await expect(page.locator('.expense-amount b')).toHaveText('$34.56')
  const feedbackPrompt = page.getByLabel('How was Tally?')
  await expect(feedbackPrompt).toBeVisible()
  await feedbackPrompt.getByRole('button', { name: 'Close', exact: true }).click()
  await page.reload()
  await expect(page.getByText('Bao Button', { exact: true })).toBeVisible()
  await expect(feedbackPrompt).toHaveCount(0)
  await expect.poll(() => analytics).toEqual(expect.arrayContaining([
    'expense_input_receipt_selected',
    'ai_receipt_requested',
    'ai_receipt_ready',
    'ai_receipt_confirmed',
  ]))
})

test('turns a detected subtotal gap into an assignable review item', async ({ page }) => {
  await page.route(`${aiPreviewURL}/functions/v1/parse-receipt`, route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      model: 'test-model',
      result: {
        version: 1,
        merchant: 'Receipt gap test',
        currency: 'USD',
        purchasedAt: '2026-08-23',
        items: [{
          id: 'item-1',
          name: 'Detected dishes',
          quantity: 1,
          unitPriceCents: 10_322,
          totalCents: 10_322,
          details: [],
          sourceLines: [],
          confidence: 'high',
        }],
        charges: [{
          id: 'charge-1',
          type: 'tax',
          label: 'Tax 8%',
          amountCents: 838,
          rateBasisPoints: 800,
          confidence: 'high',
        }],
        subtotalCents: 10_472,
        totalCents: 11_310,
        unresolvedLines: [],
      },
    }),
  }))

  await openReceiptFlow(page, 'Receipt gap test')
  await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))

  await expect(page.getByText('Detected items are $1.50 below the printed subtotal.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()
  await page.getByRole('button', { name: 'Add missing item · $1.50' }).click()
  await expect(page.getByLabel('Unrecognized item amount')).toHaveValue('1.50')
  await expect(page.getByText('$113.10')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Assign dishes' })).toBeEnabled()
})

test('shows a receipt-specific message when the scan limit is reached', async ({ page }) => {
  await page.route(`${aiPreviewURL}/functions/v1/parse-receipt`, route => route.fulfill({
    status: 429,
    headers: { 'retry-after': '600' },
    contentType: 'application/json',
    body: JSON.stringify({
      code: 'rate_limit_exceeded',
      message: 'Too many receipt scans. Try again in about 10 minutes.',
    }),
  }))

  await openReceiptFlow(page, 'Receipt rate limit')
  await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))

  await expect(page.getByRole('alert')).toContainText('Try again in about 10 minutes')
  await expect(page.getByRole('button', { name: 'Choose another photo' })).toBeVisible()
  await expect(page.getByLabel('How was Tally?')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByLabel('How was Tally?')).toBeVisible()
})

const receiptLine = { quantity: 1, details: [], sourceLines: [], confidence: 'high' }

async function serveYenRate(page: Page) {
  await page.route('https://api.frankfurter.dev/**', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: [{ date: '2026-12-22', base: 'USD', quote: 'JPY', rate: 161.74 }],
  }))
}

/** Nothing in the open form is wider than the form. */
async function expectNothingCutOff(page: Page) {
  expect(await page.getByRole('dialog').evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth + 1)).toBe(true)
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test(`splits a yen receipt in a dollar activity (${viewport.width} pixels wide)`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await serveYenRate(page)
    await page.route(`${aiPreviewURL}/functions/v1/parse-receipt`, route => route.fulfill({
      json: {
        model: 'test-model',
        result: {
          version: 1, merchant: 'Ichiran', currency: 'JPY', purchasedAt: '2026-12-22', subtotalCents: 1_500_000, totalCents: 1_617_400, unresolvedLines: [],
          items: [
            { ...receiptLine, id: 'item-1', name: 'Ramen', unitPriceCents: 750_000, totalCents: 750_000 },
            { ...receiptLine, id: 'item-2', name: 'Bao', unitPriceCents: 750_000, totalCents: 750_000 },
          ],
          charges: [{ id: 'charge-1', type: 'tax', label: 'Tax', amountCents: 117_400, rateBasisPoints: null, confidence: 'high' }],
        },
      },
    }))
    await openReceiptFlow(page, 'Tokyo dinner')
    await page.locator('input[type="file"]').nth(1).setInputFiles(path.resolve('public/og.png'))
    await expect(page.getByText('Review the receipt')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Currency, JPY. Change currency' })).toBeVisible()
    await expect(page.getByText('= $100.00')).toBeVisible()
    if (viewport.width < 720) await expectPhoneSizedFields(page, 7)
    await expectNothingCutOff(page)
    if (process.env.TALLY_CAPTURE_CURRENCY_UX) await page.screenshot({ path: `${process.env.TALLY_CAPTURE_CURRENCY_UX}/receipt-${viewport.width}.png`, animations: 'disabled' })
    await page.getByRole('button', { name: 'Assign dishes' }).click()
    await page.getByRole('button', { name: 'Assign Ramen to Preview Tester' }).click()
    await page.getByRole('button', { name: 'Next dish' }).click()
    await page.getByRole('button', { name: 'Assign Bao to Maya' }).click()
    await page.getByRole('button', { name: 'Review split' }).click()
    await expect(page.getByText('¥16,174')).toBeVisible()
    await expectNothingCutOff(page)
    if (process.env.TALLY_CAPTURE_CURRENCY_UX) await page.screenshot({ path: `${process.env.TALLY_CAPTURE_CURRENCY_UX}/receipt-split-${viewport.width}.png`, animations: 'disabled' })
    await page.getByRole('button', { name: 'Add receipt expense' }).click()
    await expect(page.locator('.expense-amount b')).toHaveText('¥16,174')
    await expect(page.locator('.balance-card')).toContainText('$50.00')
    await page.getByRole('button', { name: 'See amounts in USD. Change currency' }).click()
    await page.getByRole('option', { name: 'Japanese yen' }).click()
    await expect(page.locator('.balance-card')).toContainText('¥8,087')
  })

  test(`describes several expenses in yen (${viewport.width} pixels wide)`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await serveYenRate(page)
    let requested: string | undefined
    await page.route(`${aiPreviewURL}/functions/v1/parse-expense`, route => {
      const body = route.request().postDataJSON()
      requested = body.currency
      const memberIds = body.members.map((member: { id: string }) => member.id)
      const draft = (title: string, amountCents: number) => ({ status: 'ready', title, amountCents, payerId: memberIds[0], splitMethod: 'equal', participantIds: memberIds, exactSharesCents: [] })
      return route.fulfill({ json: { model: 'test-model', result: { status: 'ready_batch', drafts: [draft('Ramen', 1_617_400), draft('Tea', 161_740)] } } })
    })
    await openReceiptFlow(page, 'Tokyo day')
    await page.getByRole('tab', { name: 'Describe' }).click()
    await page.getByRole('button', { name: 'Currency, USD. Change currency' }).click()
    await page.getByRole('option', { name: 'Japanese yen' }).click()
    await page.getByLabel('Expense description').fill('I paid 16174 yen for ramen and 1617.4 yen for tea with Maya')
    if (viewport.width < 720) await expectPhoneSizedFields(page, 1)
    await expectNothingCutOff(page)
    if (process.env.TALLY_CAPTURE_CURRENCY_UX) await page.screenshot({ path: `${process.env.TALLY_CAPTURE_CURRENCY_UX}/describe-${viewport.width}.png`, animations: 'disabled' })
    await page.getByRole('button', { name: /Create draft/ }).click()
    await expect(page.getByText('= $110.00')).toBeVisible()
    expect(requested).toBe('JPY')
    await expectNothingCutOff(page)
    if (process.env.TALLY_CAPTURE_CURRENCY_UX) await page.screenshot({ path: `${process.env.TALLY_CAPTURE_CURRENCY_UX}/batch-${viewport.width}.png`, animations: 'disabled' })
    await page.getByRole('button', { name: 'Save 2 expenses' }).click()
    await expect(page.locator('.expense-amount b')).toHaveCount(2)
    await expect(page.locator('.balance-card')).toContainText('$55.00')
    await page.getByRole('button', { name: 'See amounts in USD. Change currency' }).click()
    await page.getByRole('option', { name: 'Japanese yen' }).click()
    // Half of ¥16,174 and of ¥1,617.40.
    await expect(page.locator('.balance-card')).toContainText('¥8,896')
  })
}
