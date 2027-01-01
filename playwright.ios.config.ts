import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4180/'

export default defineConfig({
  projects: [
    { name: 'iPhone', testDir: './e2e-ios', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
    { name: 'touch', testDir: './e2e', testMatch: 'touch-gestures.spec.ts', use: { browserName: 'chromium' } },
  ],
  use: { baseURL, locale: 'en-US' },
  webServer: {
    command: 'npm run ios:sync && vite preview --config vite.ios.config.ts --host 127.0.0.1 --port 4180 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
