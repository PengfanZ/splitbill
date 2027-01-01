import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

export const web = 'https://tally.test/splitbill/'
export const app = 'https://iphone.test/'
export const backend = 'https://live-sharing.test'
const key = 'sb_publishable_fixture'

export async function serve(page: Page, base: string, dir: string) {
  await page.route(base + '**', route => {
    const relative = new URL(route.request().url()).pathname.slice(new URL(base).pathname.length)
    return route.fulfill({ path: join(dir, relative || 'index.html') })
  })
}

export async function identify(page: Page, url: string, name: string) {
  await page.goto(url)
  await page.getByLabel('Display name').fill(name)
  await page.getByRole('button', { name: 'Continue' }).tap()
}

// Use isolated output so test configuration never enters a simulator sync or dist/.
export function buildTestApp(dir: string, target: 'web' | 'ios' | 'ios-entry') {
  const ios = target !== 'web'
  const settings = ios ? {
    TALLY_IOS_SUPABASE_URL: backend, TALLY_IOS_SUPABASE_PUBLISHABLE_KEY: key, TALLY_IOS_INVITE_BASE: web,
    TALLY_IOS_AI_EXPENSE_ENABLED: String(target === 'ios-entry'),
    TALLY_IOS_RECEIPT_SPLIT_ENABLED: String(target === 'ios-entry'),
  } : { VITE_SUPABASE_URL: backend, VITE_SUPABASE_PUBLISHABLE_KEY: key, VITE_GA_MEASUREMENT_ID: '' }
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build',
    ...(ios ? ['--config', 'vite.ios.config.ts'] : ['--base=/splitbill/']),
    '--outDir', dir], { env: { ...process.env, ...settings }, stdio: 'pipe' })
}
