import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { resolveConnectSources } from './src/security/contentSecurityPolicy'
import { insertFirstScreen } from './src/firstScreen'
import { googleMeasurementId } from './src/googleAnalytics'
import { SEARCH_PAGES } from './src/searchPages/content'
import { renderSearchPage } from './src/searchPages/renderSearchPage'

const appDescription = 'Split group expenses fairly for free—no account required, with optional live collaboration.'

function contentSecurityPolicyPlugin(supabaseUrl: string | undefined, development: boolean, googleAnalytics: boolean): Plugin {
  const connectSources = resolveConnectSources(supabaseUrl, development, googleAnalytics)
  return {
    name: 'tally-content-security-policy',
    transformIndexHtml: html => html
      .replaceAll('__TALLY_CONNECT_SOURCES__', connectSources)
      .replaceAll('__TALLY_ANALYTICS_SCRIPTS__', googleAnalytics ? 'https://www.googletagmanager.com/gtag/js' : '')
      .replaceAll('__TALLY_ANALYTICS_IMAGES__', googleAnalytics ? 'https://*.google-analytics.com https://www.googletagmanager.com' : ''),
  }
}

/** Only in builds: during development the app loads straight from source. */
const firstScreenPlugin: Plugin = {
  name: 'tally-first-screen',
  apply: 'build',
  transformIndexHtml: insertFirstScreen,
}

/** Writes the pages for particular searches as plain HTML next to the app. */
const searchPagesPlugin: Plugin = {
  name: 'tally-search-pages',
  apply: 'build',
  generateBundle() {
    const css = readFileSync(new URL('./src/searchPages/searchPages.css', import.meta.url), 'utf8')
    for (const page of SEARCH_PAGES) {
      this.emitFile({ type: 'asset', fileName: `${page.path}index.html`, source: renderSearchPage(page, css) })
    }
  },
}

export default defineConfig(({ mode }) => {
  const fileEnvironment = loadEnv(mode, process.cwd(), '')
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? fileEnvironment.VITE_SUPABASE_URL
  const googleAnalytics = mode === 'production'
    && Boolean(googleMeasurementId(process.env.VITE_GA_MEASUREMENT_ID ?? fileEnvironment.VITE_GA_MEASUREMENT_ID))

  return {
    plugins: [
      contentSecurityPolicyPlugin(supabaseUrl, mode !== 'production' || process.env.TALLY_INCLUDE_DEV_CSP === 'true', googleAnalytics),
      firstScreenPlugin,
      searchPagesPlugin,
      react(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectRegister: 'script-defer',
        includeAssets: ['favicon.svg'],
        pwaAssets: {
          image: 'public/favicon.svg',
          preset: 'minimal-2023',
          includeHtmlHeadLinks: true,
          injectThemeColor: false,
        },
        manifest: {
          id: './',
          name: 'Tally — Group expense splitter',
          short_name: 'Tally',
          description: appDescription,
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#f7f4ee',
          theme_color: '#f7f4ee',
          categories: ['finance', 'productivity'],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
          // Search pages are separate from the app, so they stay out of its offline cache.
          globIgnores: ['og.png', '*/index.html'],
        },
      }),
    ],
    server: {
      port: 3000,
    },
  }
})
