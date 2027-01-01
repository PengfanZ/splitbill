import { expect, test, type Page } from '@playwright/test'
import { simulateFile } from './bridge'
import { app, backend, buildTestApp, identify, serve } from './testBuild'

let directory: string
test.beforeAll(() => {
  directory = test.info().outputPath('entry')
  buildTestApp(directory, 'ios-entry')
})

async function openEntry(page: Page) {
  const file = await simulateFile(page)
  const unexpected: string[] = []
  await page.route('**/*', route => {
    unexpected.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await serve(page, app, directory)
  await identify(page, app, 'Alex')
  await page.getByRole('button', { name: 'Create an activity' }).tap()
  await page.getByLabel('Activity name').fill('Lunch')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).tap()
  await page.getByRole('button', { name: 'Add expense' }).tap()
  await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true')
  return { file, unexpected }
}

test('reviews a description and a voice draft before saving and never persists the source', async ({ page }) => {
  // Generate a silent input track locally. Use WebKit's actual recorder and decoder.
  await page.addInitScript(() => {
    let denied = true
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async getUserMedia() {
        if (denied) {
          denied = false
          throw new DOMException('Denied', 'NotAllowedError')
        }
        const context = new AudioContext()
        await context.resume()
        const destination = context.createMediaStreamDestination()
        const source = context.createConstantSource()
        source.offset.value = 0
        source.connect(destination)
        source.start()
        return destination.stream
      },
    } })
  })
  const { file, unexpected } = await openEntry(page)
  const modes: string[] = []
  await page.route(backend + '/functions/v1/parse-expense', route => {
    const body = route.request().postDataJSON()
    modes.push(body.inputMode)
    expect(body.viewerMemberId).toBe('me')
    if (body.inputMode === 'voice') {
      expect(body.audio.data.startsWith('UklGR')).toBe(true)
      expect(body.audio.format).toBe('wav')
    }
    const draft = {
      status: 'ready', title: body.inputMode === 'voice' ? 'Coffee' : 'Tacos', amountCents: 1200,
      payerId: 'me', splitMethod: 'equal', participantIds: body.members.map((m: { id: string }) => m.id),
      exactSharesCents: [],
    }
    return route.fulfill({ json: { result: { status: 'ready_batch', drafts: [draft] } } })
  })
  await page.getByRole('tab', { name: 'Describe' }).tap()
  await page.getByLabel('Expense description').fill('I paid 12 for tacos with Maya')
  await page.getByRole('button', { name: 'Create draft' }).tap()
  await expect(page.getByLabel('Description', { exact: true })).toHaveValue('Tacos')
  expect(file.contents).not.toContain('Tacos')
  await page.getByRole('button', { name: 'Save expense' }).tap()
  await page.getByRole('button', { name: 'Add expense' }).tap()
  await page.getByRole('tab', { name: 'Speak' }).tap()
  const start = page.getByRole('button', { name: 'Start recording' })
  await start.tap()
  await expect(page.getByRole('alert')).toContainText('Allow microphone access for Tally in Settings')
  await start.tap()
  await expect(page.getByText(/0:01 \/ 1:00/)).toBeVisible()
  await page.getByRole('button', { name: 'Stop recording' }).tap()
  await expect(page.getByLabel('Description', { exact: true })).toHaveValue('Coffee')
  expect(file.contents).not.toContain('Coffee')
  await page.getByRole('button', { name: 'Save expense' }).tap()
  await expect.poll(() => file.contents).toContain('Coffee')
  expect(file.contents).not.toMatch(/UklGR|I paid 12/)
  expect(modes).toEqual(['text', 'voice'])
  expect(unexpected).toEqual([])
})

test('handles native camera denial and photo cancellation before assigning a receipt', async ({ page }) => {
  const { file, unexpected } = await openEntry(page)
  let requests = 0
  await page.route(backend + '/functions/v1/parse-receipt', route => {
    requests++
    const body = route.request().postDataJSON()
    expect(Object.keys(body).sort()).toEqual(['currency', 'image', 'locale'])
    expect(body.image.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true)
    return route.fulfill({ json: { result: {
      version: 1, merchant: 'Cafe', currency: 'USD', purchasedAt: null,
      items: [{ id: 'one', name: 'Soup', quantity: 1, unitPriceCents: 1100, totalCents: 1100,
        details: [], sourceLines: ['Soup 11.00'], confidence: 'high' }],
      charges: [], subtotalCents: 1100, totalCents: 1100, unresolvedLines: [],
    } } })
  })
  await page.getByRole('tab', { name: 'Receipt' }).tap()
  file.photo = 'denied'
  await page.getByRole('button', { name: 'Take photo', exact: true }).tap()
  await expect(page.getByRole('alert')).toContainText('Allow camera access')
  file.photo = 'cancelled'
  const library = page.getByRole('button', { name: /Choose from library/ })
  await library.tap()
  await expect(library).toBeVisible()
  expect(requests).toBe(0)
  file.photo = 'selected'
  await library.tap()
  await expect(page.getByLabel('Soup amount')).toHaveValue('11.00')
  await page.getByRole('button', { name: 'Assign dishes' }).tap()
  await page.getByRole('button', { name: 'Assign Soup to Maya' }).tap()
  await page.getByRole('button', { name: 'Review split' }).tap()
  expect(file.contents).not.toContain('Cafe')
  await page.getByRole('button', { name: 'Add receipt expense' }).tap()
  await expect.poll(() => file.contents).toContain('Cafe')
  expect(file.contents).not.toContain('data:image')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Edit Cafe' })).toBeVisible()
  expect(requests).toBe(1)
  expect(file.photos).toEqual(['camera', 'library', 'library'])
  expect(unexpected).toEqual([])
})
