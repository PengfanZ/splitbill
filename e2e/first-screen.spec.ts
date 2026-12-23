import { expect, test } from '@playwright/test'

const intro = 'Split group expenses for free, with no account'

// The offline cache would load the app behind these tests' backs.
test.use({ serviceWorkers: 'block' })

test.describe('before the app has loaded', () => {
  test.beforeEach(async ({ page }) => {
    // Google often gives up on the app's files; so does a bad connection.
    await page.route('**/assets/*.js', route => route.abort())
  })

  test('a first-time visitor and search engines can read what Tally is', async ({ page }) => {
    await page.goto('./')
    await expect(page.getByRole('heading', { name: intro })).toBeVisible()
    await expect(page.locator('#root')).toContainText('Tally is a free bill splitter')
  })

  test('someone opening an invite does not see the intro', async ({ page }) => {
    await page.goto('./#live=A1B2C3D4E5.' + 'a'.repeat(64))
    await expect(page.locator('#root')).toContainText(intro)
    await expect(page.getByRole('heading', { name: intro })).toBeHidden()
  })

  test('someone who has used Tally before does not see the intro', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tally:frontend:v2', '{"groups":[],"friends":[],"expenses":[],"selectedGroupId":null}'))
    await page.goto('./')
    await expect(page.locator('#root')).toContainText(intro)
    await expect(page.getByRole('heading', { name: intro })).toBeHidden()
  })
})

test('nothing moves when the app takes over from the built-in first screen', async ({ page }) => {
  const layout = () => page.locator('.app-shell').first().evaluate(shell => (
    [...shell.querySelectorAll('.sidebar *, .workspace *')].map(element => {
      const box = element.getBoundingClientRect()
      return `${element.tagName}.${element.getAttribute('class') ?? ''} ${[box.x, box.y, box.width, box.height].map(Math.round).join(' ')}`
    })
  ))

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/assets/*.js', async route => {
      await held
      await route.continue()
    })
    await page.goto('./', { waitUntil: 'commit' })
    await expect(page.getByRole('heading', { name: intro })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const before = await layout()
    expect(before.length).toBeGreaterThan(50)

    release()
    await expect(page.getByLabel('Display name')).toBeVisible()
    expect(await layout()).toEqual(before)

    await page.unroute('**/assets/*.js')
    await page.evaluate(() => localStorage.clear())
  }
})
