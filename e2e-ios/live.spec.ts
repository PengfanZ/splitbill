import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, test, type Page, type Route } from '@playwright/test'
import { simulateFile } from './bridge'

const web = 'https://tally.test/splitbill/'
const app = 'https://iphone.test/'
const backend = 'https://live-sharing.test'
const key = 'sb_publishable_fixture'

async function serve(page: Page, base: string, dir: string) {
  await page.route(base + '**', route => {
    const relative = new URL(route.request().url()).pathname.slice(new URL(base).pathname.length)
    return route.fulfill({ path: join(dir, relative || 'index.html') })
  })
}

async function identify(page: Page, url: string, name: string) {
  await page.goto(url)
  await page.getByLabel('Display name').fill(name)
  await page.getByRole('button', { name: 'Continue' }).tap()
}

async function expense(page: Page, description: string, amount: string) {
  await page.getByRole('button', { name: 'Add expense' }).tap()
  await page.getByLabel('Description').fill(description)
  await page.getByLabel('Amount', { exact: true }).fill(amount)
  await page.getByRole('button', { name: 'Save expense' }).tap()
}

test('a Live invite travels from iPhone to web and back, including after a cold start', async ({ page, browser }, info) => {
  test.setTimeout(90_000)
  const iosDir = info.outputPath('ios')
  const webDir = info.outputPath('web')
  // Build into isolated test output. Neither the simulator nor dist/ should
  // ship the test project, even if these tests fail.
  for (const ios of [true, false]) {
    const settings = ios
      ? { TALLY_IOS_SUPABASE_URL: backend, TALLY_IOS_SUPABASE_PUBLISHABLE_KEY: key, TALLY_IOS_INVITE_BASE: web }
      : { VITE_SUPABASE_URL: backend, VITE_SUPABASE_PUBLISHABLE_KEY: key, VITE_GA_MEASUREMENT_ID: '' }
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build',
      ...(ios ? ['--config', 'vite.ios.config.ts'] : ['--base=/splitbill/']),
      '--outDir', ios ? iosDir : webDir], { env: { ...process.env, ...settings }, stdio: 'pipe' })
  }

  const code = 'AB12CD34EF'
  const token = 'a'.repeat(64)
  let revision = 0
  let snapshot: unknown
  const rpc = async (route: Route) => {
    const method = new URL(route.request().url()).pathname.split('/').pop()
    const body = route.request().postDataJSON()
    const row = () => ({ code, revision, snapshot, updated_at: new Date().toISOString() })
    const reply = (value: unknown) => route.fulfill({ json: [value] })
    if (method === 'record_analytics_event') return route.fulfill({ status: 204 })
    if (method === 'create_shared_activity') {
      snapshot = body.p_snapshot
      revision = 1
      return reply({ ...row(), edit_token: token })
    }
    if (body.p_code !== code || body.p_edit_token !== token) return route.fulfill({ status: 404, json: [] })
    if (method === 'update_shared_activity_v3') {
      if (body.p_expected_revision !== revision) return reply({ ...row(), conflicted: true })
      snapshot = body.p_snapshot
      revision++
      return reply({ ...row(), conflicted: false })
    }
    if (method === 'load_shared_activity' || method === 'poll_shared_activity') return reply(row())
    return route.abort()
  }
  const file = await simulateFile(page)
  await serve(page, app, iosDir)
  await page.route(backend + '/rest/v1/rpc/**', rpc)
  await identify(page, app, 'Alex')
  await page.getByRole('button', { name: 'Create an activity' }).tap()
  await page.getByLabel('Activity name').fill('Weekend')
  await page.getByLabel(/Add friends/).fill('Maya')
  await page.getByRole('button', { name: 'Create activity' }).tap()
  await expense(page, 'Dinner', '42')
  await page.getByRole('button', { name: 'Share', exact: true }).tap()
  await page.getByRole('button', { name: 'Start live activity' }).tap()
  const qr = page.getByRole('dialog', { name: 'Scan to join Weekend' })
  await expect(qr).toBeVisible()
  file.cancelled = true
  await qr.getByRole('button', { name: 'Share link' }).tap()
  await expect.poll(() => file.shared.length).toBe(1)
  await expect(qr).toBeVisible()
  await qr.getByRole('button', { name: 'Copy link' }).tap()
  await expect(qr).toBeHidden()
  expect(file.shared.map(s => s.method)).toEqual(['shareLink', 'copyLink'])
  const invite = file.shared[0].options.url
  expect(invite === web + '#live=' + code + '.' + token && invite === file.shared[1].options.url).toBe(true)
  expect(new URL(page.url()).origin).toBe(new URL(app).origin)
  expect(await page.evaluate(() => JSON.stringify(localStorage).includes('editToken'))).toBe(false)

  const editor = await browser.newPage({ hasTouch: true, serviceWorkers: 'block' })
  await serve(editor, web, webDir)
  await editor.route(backend + '/rest/v1/rpc/**', rpc)
  await identify(editor, web, 'Maya')
  await editor.goto(invite)
  await expect(editor.getByText('Live · revision 1')).toBeVisible()
  await expect(editor.getByText('Dinner', { exact: true })).toBeVisible()
  await expense(editor, 'Taxi', '20')
  await expect(editor.getByText('Live · revision 2')).toBeVisible()
  await page.evaluate(() => localStorage.clear())
  await page.goto(app)
  await expect(page.getByText('Live · revision 2')).toBeVisible()
  await expect(page.getByText('Taxi', { exact: true })).toBeVisible()
  await expense(page, 'Coffee', '6')
  await expect(page.getByText('Live · revision 3')).toBeVisible()
  await editor.reload()
  await expect(editor.getByText('Coffee', { exact: true })).toBeVisible()
  await expect(editor.getByText('Live · revision 3')).toBeVisible()
  await editor.close()

  const guest = await browser.newPage({ hasTouch: true })
  await simulateFile(guest)
  await serve(guest, app, iosDir)
  await guest.route(backend + '/rest/v1/rpc/**', rpc)
  await identify(guest, app, 'Maya')
  await guest.getByRole('button', { name: 'Join from a link' }).tap()
  const input = guest.getByLabel('Shared activity link')
  const open = guest.getByRole('button', { name: 'Open activity' })
  await input.fill(invite.replace(web, 'https://other.test/'))
  await open.tap()
  await expect(guest.getByRole('alert')).toContainText('Paste a valid')
  await input.fill(invite)
  await open.tap()
  await expect(guest.getByText('Live · revision 3')).toBeVisible()
  await expect(guest.getByText('Coffee', { exact: true })).toBeVisible()
  await guest.close()
})
