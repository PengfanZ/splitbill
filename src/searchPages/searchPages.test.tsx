import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AboutTally } from '../components/AboutTally'
import { SUPPORTED_CURRENCIES } from '../domain/currency'
import { toMainAmount } from '../domain/exchange'
import { calculateSettlements, createEqualShares, money } from '../domain/expenses'
import type { Expense, Member } from '../domain/models'
import { calculateReceiptSplit } from '../features/receiptSplit/receiptAllocation'
import type { ReceiptDraft } from '../features/receiptSplit/receiptContract'
import { MAX_ACTIVITY_EXPENSES } from '../features/sharing/sharedActivityLimits'
import { SEARCH_PAGES, type SearchPage } from './content'
import { renderSearchPage } from './renderSearchPage'

const pageAt = (path: string) => SEARCH_PAGES.find(page => page.path === path)!
const parse = (page: SearchPage) => new DOMParser().parseFromString(renderSearchPage(page, 'body { margin: 0 }'), 'text/html')
const people = (...names: string[]): Member[] => names.map(name => ({ id: name, name, initials: name[0], color: '#000' }))

function expense(title: string, amount: number, payerId: string, split: string[] | Record<string, number>): Expense {
  const shares = Array.isArray(split) ? createEqualShares(split.map(id => ({ id })), amount, title) : split
  return { id: title, groupId: 'example', title, amount, payerId, splitMethod: Array.isArray(split) ? 'equal' : 'exact', shares, createdAt: '2026-12-28T00:00:00Z' }
}

describe('the worked examples', () => {
  it('settle the trip the way Tally does', () => {
    const everyone = ['Maya', 'Jordan', 'Sam', 'Priya']
    const settlements = calculateSettlements(people(...everyone), [
      expense('Apartment', 640, 'Maya', everyone),
      expense('Dinner', toMainAmount(90, 0.9), 'Jordan', everyone),
      expense('Museum tickets', 45, 'Sam', ['Jordan', 'Sam', 'Priya']),
    ])
    expect(pageAt('split-trip-expenses/').example.results).toEqual(settlements.map(({ from, to, amount }) => `${from.name} pays ${to.name} ${money(amount)}`))
  })

  it('split the restaurant bill the way Tally does', () => {
    const item = (id: string, totalCents: number) => ({ id, name: id, quantity: 1, totalCents, modifiers: [] })
    const draft = { items: [item('pizza', 2400), item('salad', 1200), item('salmon', 2800)] } as unknown as ReceiptDraft
    const split = calculateReceiptSplit(draft, people('Maya', 'Jordan', 'Sam'), { pizza: ['Maya', 'Jordan'], salad: ['Maya'], salmon: ['Sam'] }, [
      { id: 'tax', type: 'tax', label: 'Tax', amountCents: 512, rateBasisPoints: null, confidence: 'high', allocationMethod: 'proportional' },
      { id: 'tip', type: 'tip', label: 'Tip', amountCents: 6400 * 0.2, rateBasisPoints: 2000, confidence: 'high', allocationMethod: 'proportional' },
    ], 'example')
    const { example } = pageAt('split-restaurant-bill/')
    expect(split.totalCents).toBe(8192)
    expect(example.intro).toContain('$81.92')
    expect(example.results).toEqual(split.members.map(({ memberId, totalCents }) => `${memberId}: ${money(totalCents / 100)}`))
  })

  it('settle the month between roommates the way Tally does', () => {
    const everyone = ['Maya', 'Jordan', 'Sam']
    const settlements = calculateSettlements(people(...everyone), [
      expense('Rent', 2400, 'Maya', { Maya: 900, Jordan: 800, Sam: 700 }),
      expense('Electricity', 96, 'Jordan', everyone),
      expense('Internet', 60, 'Sam', everyone),
      expense('Groceries', 75, 'Sam', ['Maya', 'Sam']),
    ])
    expect(pageAt('split-bills-with-roommates/').example.results).toEqual(settlements.map(({ from, to, amount }) => `${from.name} pays ${to.name} ${money(amount)}`))
  })

  it('settle the Chinese example the way Tally does', () => {
    const everyone = ['小林', '小陈', '小周', '小吴']
    const settlements = calculateSettlements(people(...everyone), [
      expense('民宿', 1200, '小林', everyone),
      expense('晚餐', 480, '小陈', everyone),
      expense('包车', 300, '小周', ['小陈', '小周', '小吴']),
    ])
    expect(pageAt('zh/').example.results).toEqual(settlements.map(({ from, to, amount }) => `${from.name}付给${to.name} ${money(amount, 'CNY', 'zh-CN')}`))
  })
})

it('states the limits Tally really has', () => {
  const text = JSON.stringify(SEARCH_PAGES)
  expect(text).toContain(`It supports ${SUPPORTED_CURRENCIES.length} currencies`)
  expect(text).toContain(`${SUPPORTED_CURRENCIES.length} 种货币`)
  expect(text).toContain(`up to ${MAX_ACTIVITY_EXPENSES.toLocaleString('en-US')} expenses`)
})

describe.each(SEARCH_PAGES.map(page => [page.path, page] as const))('%s', (path, page) => {
  const url = `https://pengfanz.github.io/splitbill/${path}`

  it('describes itself to search engines', () => {
    const { head, documentElement } = parse(page)
    expect(head.querySelector('title')?.textContent).toBe(page.title)
    expect(head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(page.description)
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(url)
    expect(documentElement.lang).toBe(page.locale === 'en' ? 'en' : 'zh-Hans')
    // Longer ones are cut off in results.
    expect(page.title.length).toBeLessThanOrEqual(60)
    expect(page.description.length).toBeLessThanOrEqual(160)
  })

  it('has one main heading, runs no scripts, and links to Tally and the other pages', () => {
    const { body, documentElement } = parse(page)
    expect([...body.querySelectorAll('h1')].map(heading => heading.textContent)).toEqual([page.heading])
    expect(documentElement.querySelector('script')).toBeNull()
    expect(body.querySelector('.button')?.getAttribute('href')).toBe('../')
    expect([...body.querySelectorAll('footer a')].map(link => link.getAttribute('href'))).toEqual(
      ['../', ...SEARCH_PAGES.filter(other => other !== page).map(other => `../${other.path}`)],
    )
  })

  it('says something no other page says', () => {
    for (const other of SEARCH_PAGES.filter(candidate => candidate !== page)) {
      expect(page.title).not.toBe(other.title)
      expect(page.description).not.toBe(other.description)
      expect(page.heading).not.toBe(other.heading)
    }
  })
})

it('marks only the Chinese introduction as a translation of the homepage', () => {
  const translations = (path: string) => [...parse(pageAt(path)).querySelectorAll('link[hreflang]')].map(link => [link.getAttribute('hreflang'), link.getAttribute('href')])
  expect(translations('zh/')).toEqual([
    ['en', 'https://pengfanz.github.io/splitbill/'],
    ['zh-Hans', 'https://pengfanz.github.io/splitbill/zh/'],
    ['x-default', 'https://pengfanz.github.io/splitbill/'],
  ])
  expect(translations('split-trip-expenses/')).toEqual([])
})

it('is linked from the first screen, so people and search engines can find every page', () => {
  render(<AboutTally />)
  const links = within(screen.getByRole('navigation', { name: 'Guides' })).getAllByRole('link')
  expect(links.map(link => link.getAttribute('href'))).toEqual(SEARCH_PAGES.map(page => page.path))
})
