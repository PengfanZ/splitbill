import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { IDENTITY_KEY } from './data/identity'
import { STORAGE_KEY } from './data/storage'
import { calculateMemberBalance, calculateSettlements } from './domain/expenses'
import { CURRENT_USER } from './domain/members'
import { GroupDashboard } from './features/activity/ActivityDashboard'
import { CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID } from './features/changelog/changelog'
import { buildCsvExportRows, serializeCsv } from './features/dataExport/activityCsv'
import { buildShareSummary } from './features/sharing/shareActivity'
import { createSharedActivity } from './features/sharing/sharedActivity'
import { sharedActivitySchema } from './features/sharing/sharedActivitySchema'
import { LocalizationProvider } from './i18n/LocalizationContext'
import type { AppLocale } from './i18n/localization'
import { ONE_CURRENCY_ACTIVITIES } from './test/oneCurrencyActivities'

/*
 * What activities with one currency looked like, calculated and saved before several currencies were supported.
 * The files in src/test/baseline were written by that version. If one of them changes, one-currency activities changed.
 */

vi.mock('./i18n/localization', async importOriginal => ({
  ...await importOriginal<typeof import('./i18n/localization')>(),
  getLocalTimeZone: () => 'America/New_York',
}))

const LOCALES: AppLocale[] = ['en', 'zh-CN']
const baseline = (name: string) => `./test/baseline/${name}.txt`

/** Leaves out what differs between runs and machines (React's generated IDs and ICU's narrow spaces), and what's inside icons. */
function stableHtml(html: string) {
  const ids = new Map<string, string>()
  return html
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/(?:«r[0-9a-z]+»|_r_[0-9a-z]+_|:r[0-9a-z]+:)/g, id => {
      if (!ids.has(id)) ids.set(id, `id${ids.size + 1}`)
      return ids.get(id)!
    })
    .replace(/<svg[^>]*class="([^"]*)".*?<\/svg>/g, '<svg class="$1">')
    .replaceAll('><', '>\n<')
}

function stableState(stored: string) {
  const ids = new Map<string, string>()
  return JSON.stringify(JSON.parse(stored), null, 2)
    .replace(/\b(group|friend|expense|settlement)-\d+-[0-9a-z]+/g, (id, kind: string) => {
      if (!ids.has(id)) ids.set(id, `${kind}#${ids.size + 1}`)
      return ids.get(id)!
    })
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '<time>')
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T17:00:00.000Z') })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe.each(ONE_CURRENCY_ACTIVITIES)('one-currency activity: $name', ({ name, group, members, expenses }) => {
  it('keeps its balances and suggested payments', async () => {
    const balances = members.map(member => `${member.id} ${calculateMemberBalance(member.id, expenses).toFixed(4)}`)
    const settlements = calculateSettlements(members, expenses).map(item => `${item.from.id} -> ${item.to.id} ${item.amount}`)
    await expect(['balances', ...balances, 'suggested payments', ...settlements].join('\n')).toMatchFileSnapshot(baseline(`${name}.money`))
  })

  it('keeps its exports and shared summary', async () => {
    const files = LOCALES.flatMap(locale => [
      `# csv everyone ${locale}`,
      serializeCsv(buildCsvExportRows(group, members, expenses, { type: 'activity' }), locale),
      `# csv one person ${locale}`,
      serializeCsv(buildCsvExportRows(group, members, expenses, { type: 'member', memberId: 'me' }), locale),
      `# summary ${locale}`,
      buildShareSummary(group, members, expenses, { locale }),
    ])
    await expect(files.join('\n').replaceAll('\r\n', '\n')).toMatchFileSnapshot(baseline(`${name}.exports`))
  })

  it('still loads when shared, with nothing added or removed', () => {
    const datedExpenses = expenses.filter(expense => expense.createdAt !== 'Just now')
    const activity = createSharedActivity(group, members, datedExpenses)
    expect(sharedActivitySchema.parse(JSON.parse(JSON.stringify(activity)))).toEqual(activity)
  })

  it.each(LOCALES)('keeps its screen in %s', async locale => {
    const actions = {
      onAddExpense: vi.fn(), onAddFriend: vi.fn(), onCategoriesChange: vi.fn(), onCurrencyChange: vi.fn(), onCurrentMemberChange: vi.fn(),
      onDeleteExpense: vi.fn(), onEditExpense: vi.fn(), onExportData: vi.fn(), onRemoveFriend: vi.fn(), onRestoreFriend: vi.fn(),
      onSettleUp: vi.fn(), onShareLive: vi.fn(), onShareSummary: vi.fn(), onSwitchActivity: vi.fn(),
    }
    const user = userEvent.setup()
    const { container } = render(
      <LocalizationProvider initialLocale={locale}>
        <GroupDashboard group={group} members={members} expenses={expenses} query="" activityFeedback={null} currentUserLabel="Alex" {...actions} />
      </LocalizationProvider>,
    )
    const views = [container.innerHTML]
    await user.click(screen.getAllByRole('tab')[2])
    views.push(container.innerHTML)
    await user.click(screen.getByRole('button', { name: locale === 'en' ? 'Activity options' : '活动选项' }))
    views.push(document.body.querySelector('[role="dialog"]')!.innerHTML)
    await expect(stableHtml(views.join('\n\n'))).toMatchFileSnapshot(baseline(`${name}.screen.${locale}`))
  })
})

describe('one-currency activity from creation to settled', () => {
  it('saves the same data and never asks for an exchange rate', async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', request)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(CURRENT_USER))
    localStorage.setItem(CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID)
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getAllByRole('button', { name: 'Create an activity' })[0])
    await user.type(screen.getByLabelText('Activity name'), 'Ski weekend')
    await user.type(screen.getByLabelText(/Add friends/), 'Maya, Leo')
    await user.click(screen.getByRole('button', { name: 'Create activity' }))

    const addExpense = async (title: string, amount: string) => {
      await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
      await user.type(screen.getByLabelText('Amount'), amount)
      await user.type(screen.getByLabelText('Description'), title)
    }
    await addExpense('Lift tickets', '240')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    await addExpense('Cabin', '361.50')
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    await user.type(screen.getByLabelText('You share'), '100')
    await user.type(screen.getByLabelText('Maya share'), '161.50')
    await user.type(screen.getByLabelText('Leo share'), '100')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    await user.click(screen.getByRole('button', { name: 'Edit Lift tickets' }))
    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '270')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const owed = screen.getByText('Maya owes You').closest<HTMLElement>('.balance-row')!
    await user.click(within(owed).getByRole('button', { name: 'Settle up' }))
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).expenses).toHaveLength(3))
    await expect(stableState(localStorage.getItem(STORAGE_KEY)!)).toMatchFileSnapshot(baseline('created-in-app.saved'))
    expect(request.mock.calls.filter(([url]) => String(url).includes('frankfurter'))).toEqual([])
  })
})
