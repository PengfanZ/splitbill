import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { translate } from './i18n/localization'
import { SEARCH_PAGES } from './searchPages/content'

const rootFile = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

describe('public discoverability metadata', () => {
  it('publishes complete canonical, search, and social metadata', () => {
    const html = rootFile('index.html')
    expect(html).toContain('<title>Tally: Free Bill Splitter for Groups, No Account Needed</title>')
    // The app sets its own title once it runs, and that is the one Google keeps.
    expect(html).toContain(`<title>${translate('en', 'app.title')}</title>`)
    expect(html).toContain('name="description" content="Split group expenses')
    expect(html).toContain('rel="canonical" href="https://pengfanz.github.io/splitbill/"')
    expect(html).toContain('name="robots" content="index, follow, max-image-preview:large"')
    expect(html).toContain('name="google-site-verification" content="UJ0wLrIV1_eEZLCL4R__a6UJqqDRlsludZk5iDojnsg"')
    expect(html).toContain('property="og:title" content="Tally: Free Bill Splitter for Groups, No Account Needed"')
    expect(html).toContain('property="og:image" content="https://pengfanz.github.io/splitbill/og.png"')
    expect(html).toContain('name="twitter:card" content="summary_large_image"')
  })

  it('points agents that fetch the page to llms.txt', () => {
    const html = rootFile('index.html')
    expect(html).toContain('<link rel="alternate" type="text/plain" title="Setup guide for AI agents" href="https://pengfanz.github.io/splitbill/llms.txt" />')
    expect(html.match(/<noscript>(.*?)<\/noscript>/s)?.[1]).toContain('https://pengfanz.github.io/splitbill/llms.txt')
  })

  it('publishes valid WebApplication structured data allowed by the content security policy', () => {
    const html = rootFile('index.html')
    const serialized = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1]
    expect(serialized).toBeTruthy()
    const metadata = JSON.parse(serialized!)
    expect(metadata).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Tally',
      applicationCategory: 'FinanceApplication',
      isAccessibleForFree: true,
      offers: { price: '0', priceCurrency: 'USD' },
      inLanguage: ['en', 'zh-CN'],
    })
    const hash = createHash('sha256').update(serialized!).digest('base64')
    expect(html).toContain(`'sha256-${hash}'`)
  })

  it('links the English and Chinese pages as translations of each other', () => {
    const html = rootFile('index.html')
    expect(html).toContain('hreflang="en" href="https://pengfanz.github.io/splitbill/"')
    expect(html).toContain('hreflang="zh-Hans" href="https://pengfanz.github.io/splitbill/zh/"')
    expect(html).toContain('hreflang="x-default" href="https://pengfanz.github.io/splitbill/"')
  })

  it('allows crawling and lists the app and every search page in the sitemap', () => {
    const robots = rootFile('public/robots.txt')
    const sitemap = rootFile('public/sitemap.xml')
    expect(robots).toContain('User-agent: *\nAllow: /')
    expect(robots).toContain('Sitemap: https://pengfanz.github.io/splitbill/sitemap.xml')
    expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])).toEqual(
      ['', ...SEARCH_PAGES.map(page => page.path)].map(path => `https://pengfanz.github.io/splitbill/${path}`),
    )
  })
})
