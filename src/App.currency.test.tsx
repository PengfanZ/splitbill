import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { IDENTITY_KEY } from './data/identity'
import { parseState, STORAGE_KEY } from './data/storage'
import { VIEW_CURRENCY_KEY } from './data/viewCurrency'
import { convertTypedExpense } from './domain/exchange'
import { CURRENT_USER } from './domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member } from './domain/models'
import { CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID } from './features/changelog/changelog'
import type { LiveActivityClient } from './features/liveSharing/liveActivityConfig'
import { buildLiveActivityUrl } from './features/liveSharing/liveActivityLink'
import { createSharedActivity, isSharedActivity, type SharedActivity } from './features/sharing/sharedActivity'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const plain: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD' }
const trip: ActivityGroup = { ...plain, rates: { base: 'USD', setAt: '2026-12-20T00:00:00.000Z', values: { JPY: 160, EUR: 0.9 } } }
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, EUR: 0.93472 } }
const ramen: Expense = convertTypedExpense({
  id: 'ramen', groupId: 'trip', title: 'Ramen dinner', amount: 8000, payerId: 'me', splitMethod: 'equal', shares: { me: 0, maya: 0 }, createdAt: '2026-12-21T10:00:00.000Z',
}, 'JPY', 160)
const hotel: Expense = { id: 'hotel', groupId: 'trip', title: 'Hotel', amount: 100, payerId: 'maya', splitMethod: 'equal', shares: { me: 50, maya: 50 }, createdAt: '2026-12-20T10:00:00.000Z' }
const credentials = { code: 'A1B2C3D4E5', editToken: 'a'.repeat(64) }

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  localStorage.setItem(IDENTITY_KEY, JSON.stringify(CURRENT_USER))
  localStorage.setItem(CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID)
})

const saved = () => parseState(localStorage.getItem(STORAGE_KEY))
const ratesClient = () => ({ latest: vi.fn().mockResolvedValue(latest) })

function openLocal(group: ActivityGroup, expenses: Expense[], client = ratesClient(), props: Parameters<typeof App>[0] = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ groups: [group], friends: [maya], expenses, selectedGroupId: group.id }))
  render(<App ratesClient={client} {...props} />)
  return client
}

async function openLive(group: ActivityGroup, expenses: Expense[], client = ratesClient(), props: Parameters<typeof App>[0] = {}) {
  let record = { code: credentials.code, revision: 1, snapshot: createSharedActivity(group, [CURRENT_USER, maya], expenses), updatedAt: '2026-12-22T00:00:00.000Z' }
  const live = {
    create: vi.fn(),
    load: vi.fn(async () => record),
    poll: vi.fn(),
    update: vi.fn(async (_: unknown, snapshot: SharedActivity) => (record = { ...record, revision: record.revision + 1, snapshot })),
  }
  window.history.replaceState(null, '', new URL(buildLiveActivityUrl(credentials, 'https://pengfanz.github.io/splitbill/')).hash)
  render(<App liveActivityClient={live as unknown as LiveActivityClient} ratesClient={client} {...props} />)
  await screen.findByText('Live · revision 1')
  return live
}

async function addYenTaxi(user: UserEvent) {
  await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
  const dialog = screen.getByRole('dialog')
  await user.type(within(dialog).getByLabelText('Amount'), '4800')
  await user.type(within(dialog).getByLabelText('Description'), 'Taxi')
  await user.click(within(dialog).getByRole('button', { name: /^Currency, / }))
  await user.click(screen.getByRole('option', { name: 'Japanese yen' }))
  await within(dialog).findByText(/^= \$/)
  await user.click(within(dialog).getByRole('button', { name: 'Save expense' }))
}

async function changeRate(user: UserEvent, rate: string) {
  await user.click(screen.getByRole('button', { name: /Edit rate/ }))
  const field = screen.getByLabelText(/Rate for this activity/)
  await user.clear(field)
  await user.type(field, rate)
}

describe('saving expenses in another currency', () => {
  it('adds the rates and the expense to a local activity', async () => {
    const user = userEvent.setup()
    openLocal(plain, [hotel])
    await addYenTaxi(user)
    await waitFor(() => expect(saved().expenses).toHaveLength(2))
    expect(saved().groups[0].rates).toMatchObject({ base: 'USD', values: latest.values })
    expect(saved().expenses[0]).toMatchObject({ title: 'Taxi', amount: 29.68, original: { currency: 'JPY', amount: 4800 } })
    expect(saved().expenses[1]).toEqual(hotel)
  })

  it('adds both to a Live activity in one update that passes the shared checks', async () => {
    const user = userEvent.setup()
    const live = await openLive(plain, [hotel])
    await addYenTaxi(user)
    await waitFor(() => expect(live.update).toHaveBeenCalledOnce())
    const snapshot = live.update.mock.calls[0][1]
    expect(snapshot.group.rates).toMatchObject({ base: 'USD', values: latest.values })
    expect(snapshot.expenses.map(item => item.amount)).toEqual([29.68, 100])
    expect(isSharedActivity(snapshot)).toBe(true)
  })

  it.each(['local', 'live'])('recalculates the other yen entries when the rate is changed with an edit (%s)', async kind => {
    const user = userEvent.setup()
    const train = { ...ramen, id: 'train', title: 'Train' }
    const live = kind === 'live' ? await openLive(trip, [ramen, train, hotel]) : null
    if (!live) openLocal(trip, [ramen, train, hotel])
    await user.click(screen.getByRole('button', { name: 'Edit Ramen dinner' }))
    await changeRate(user, '100')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(live ? live.update.mock.calls.length : saved().groups[0].rates!.values.JPY).toBe(live ? 1 : 100))
    const { expenses } = live ? live.update.mock.calls[0][1] : saved()
    expect(expenses.map(item => [item.title, item.amount])).toEqual([['Ramen dinner', 80], ['Train', 80], ['Hotel', 100]])
    expect(expenses[1].updatedAt).toBeUndefined()
    if (live) expect(isSharedActivity(live.update.mock.calls[0][1])).toBe(true)
  })

  it('makes no rate request in an activity with one currency', async () => {
    const user = userEvent.setup()
    const client = openLocal(plain, [hotel])
    await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
    await user.type(screen.getByLabelText('Amount'), '12')
    await user.type(screen.getByLabelText('Description'), 'Coffee')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    await waitFor(() => expect(saved().expenses).toHaveLength(2))
    expect(saved().groups[0]).toEqual(plain)
    expect(saved().expenses[0]).not.toHaveProperty('original')
    expect(client.latest).not.toHaveBeenCalled()
  })
})

const chosenViews = () => JSON.parse(localStorage.getItem(VIEW_CURRENCY_KEY)!) as Record<string, string>
const summary = () => screen.getByRole('region', { name: 'Activity summary' })
async function seeAmountsIn(user: UserEvent, name: string) {
  await user.click(screen.getByRole('button', { name: /^See amounts in / }))
  await user.click(screen.getByRole('option', { name }))
}
async function openOptions(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Activity options' }))
}

describe('choosing a currency to see', () => {
  it('remembers it for the activity, changes the activity list, and saves nothing in the activity', async () => {
    const user = userEvent.setup()
    openLocal(trip, [ramen, hotel])
    const before = localStorage.getItem(STORAGE_KEY)
    const inList = () => screen.getByRole('button', { name: 'Open Tokyo trip activity' })
    expect(inList()).toHaveTextContent('You owe $25.00')
    await seeAmountsIn(user, 'Japanese yen')
    expect(summary()).toHaveTextContent('¥4,000')
    expect(inList()).toHaveTextContent('You owe ¥4,000')
    expect(chosenViews()).toEqual({ 'local:trip': 'JPY' })
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before)
    await seeAmountsIn(user, 'US dollar')
    expect(summary()).toHaveTextContent('$25.00')
    expect(chosenViews()).toEqual({})
  })

  it('opens with the remembered currency', () => {
    localStorage.setItem(VIEW_CURRENCY_KEY, JSON.stringify({ 'local:trip': 'EUR' }))
    openLocal(trip, [ramen, hotel])
    expect(summary()).toHaveTextContent('€22.50')
  })

  it('is separate for a Live activity and sends nothing to it', async () => {
    const user = userEvent.setup()
    const live = await openLive(trip, [ramen, hotel])
    await seeAmountsIn(user, 'Japanese yen')
    expect(chosenViews()).toEqual({ [`live:${credentials.code}`]: 'JPY' })
    expect(live.update).not.toHaveBeenCalled()
  })

  it('is forgotten when the activity is deleted', async () => {
    const user = userEvent.setup()
    localStorage.setItem(VIEW_CURRENCY_KEY, JSON.stringify({ 'local:trip': 'JPY', 'local:other': 'EUR' }))
    openLocal(trip, [ramen, hotel])
    await user.click(screen.getByRole('button', { name: 'Delete Tokyo trip activity' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(chosenViews()).toEqual({ 'local:other': 'EUR' }))
  })

  it('is forgotten when everything is reset', async () => {
    const user = userEvent.setup()
    localStorage.setItem(VIEW_CURRENCY_KEY, JSON.stringify({ 'local:trip': 'JPY', 'live:ABC': 'EUR' }))
    openLocal(trip, [ramen, hotel])
    await user.click(screen.getByRole('button', { name: 'Reset local data' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset data' }))
    await waitFor(() => expect(chosenViews()).toEqual({}))
  })
})

describe('changing rates in activity options', () => {
  it.each(['local', 'live'])('recalculates every entry in that currency (%s)', async kind => {
    const user = userEvent.setup()
    const live = kind === 'live' ? await openLive(trip, [ramen, hotel]) : null
    if (!live) openLocal(trip, [ramen, hotel])
    await openOptions(user)
    const field = screen.getByLabelText(/Japanese yen/)
    await user.clear(field)
    await user.type(field, '100')
    await user.click(screen.getByRole('button', { name: 'Save rates' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText('Exchange rates updated.')).toBeVisible()
    const activity = live ? live.update.mock.calls[0][1] : { group: saved().groups[0], expenses: saved().expenses }
    expect(activity.group.rates!.values).toEqual({ JPY: 100, EUR: 0.9 })
    expect(activity.expenses.map(item => item.amount)).toEqual([80, 100])
    if (live) expect(isSharedActivity(activity)).toBe(true)
  })

  it('lets the main currency change again once nothing uses another one, and keeps the rates right', async () => {
    const user = userEvent.setup()
    openLocal({ ...trip, rates: { ...trip.rates!, values: { JPY: 160, EUR: 0.8 } } }, [hotel])
    await openOptions(user)
    await user.click(screen.getByRole('button', { name: 'Activity currency, USD' }))
    await user.click(screen.getByRole('option', { name: 'EUR' }))
    await waitFor(() => expect(saved().groups[0].currency).toBe('EUR'))
    expect(saved().groups[0].rates).toMatchObject({ base: 'EUR', values: { USD: 1.25, JPY: 200 } })
    expect(saved().expenses).toEqual([hotel])
  })
})

describe('settling up in another currency', () => {
  it.each(['local', 'live'])('opens in the chosen currency, clears the debt and names what was paid (%s)', async kind => {
    const user = userEvent.setup()
    const live = kind === 'live' ? await openLive(trip, [ramen, hotel]) : null
    if (!live) openLocal(trip, [ramen, hotel])
    await seeAmountsIn(user, 'Japanese yen')
    await user.click(screen.getAllByRole('button', { name: 'Settle up' })[0])
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Payment amount')).toHaveValue(4000)
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText(/paid Maya ¥4,000\. Remaining balances were recalculated\./)).toBeVisible()
    const activity = live ? live.update.mock.calls[0][1] : { group: saved().groups[0], expenses: saved().expenses }
    expect(activity.expenses[0]).toMatchObject({ kind: 'settlement', amount: 25, original: { currency: 'JPY', amount: 4000 } })
    expect(summary()).toHaveTextContent('¥0')
    if (live) expect(isSharedActivity(activity)).toBe(true)
  })

  it.each(['local', 'live'])('saves rates that come with the first payment in another currency (%s)', async kind => {
    const user = userEvent.setup()
    const live = kind === 'live' ? await openLive(plain, [hotel]) : null
    if (!live) openLocal(plain, [hotel])
    await user.click(screen.getAllByRole('button', { name: 'Settle up' })[0])
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Currency, / }))
    await user.click(screen.getByRole('option', { name: 'Japanese yen' }))
    await within(dialog).findByText('= $50.00')
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const activity = live ? live.update.mock.calls[0][1] : { group: saved().groups[0], expenses: saved().expenses }
    expect(activity.group.rates!.values).toEqual(latest.values)
    expect(activity.expenses[0]).toMatchObject({ amount: 50, original: { currency: 'JPY', amount: 8087 } })
    if (live) expect(live.update).toHaveBeenCalledOnce()
  })
})

describe('adding several described expenses in another currency', () => {
  it.each(['local', 'live'])('saves the rates and every expense together (%s)', async kind => {
    const user = userEvent.setup()
    const draft = (title: string, amount: number) => ({ status: 'ready' as const, title, amountCents: amount * 100, payerId: 'me', splitMethod: 'equal' as const, participantIds: ['me', 'maya'], exactSharesCents: [] })
    const aiExpenseClient = { parseBatch: vi.fn().mockResolvedValue({ status: 'ready_batch', drafts: [draft('Tea', 2400), draft('Taxi', 4800)] }) } as unknown as NonNullable<Parameters<typeof App>[0]>['aiExpenseClient']
    // The new rate also applies to the ramen already there.
    const live = kind === 'live' ? await openLive(trip, [ramen, hotel], undefined, { aiExpenseClient }) : null
    if (!live) openLocal(trip, [ramen, hotel], undefined, { aiExpenseClient })
    await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
    await user.click(screen.getByRole('tab', { name: 'Describe' }))
    await user.type(screen.getByLabelText('Expense description'), 'I paid for tea and a taxi for Maya and me')
    await user.click(screen.getByRole('button', { name: /Create draft/ }))
    await screen.findByRole('button', { name: 'Save 2 expenses' })
    await changeRate(user, '100')
    await user.click(screen.getByRole('button', { name: 'Save 2 expenses' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const activity = live ? live.update.mock.calls[0][1] : { group: saved().groups[0], expenses: saved().expenses }
    expect(activity.group.rates!.values.JPY).toBe(100)
    expect(activity.expenses.map(item => [item.title, item.amount]).sort()).toEqual([['Hotel', 100], ['Ramen dinner', 80], ['Taxi', 48], ['Tea', 24]])
    if (live) {
      expect(live.update).toHaveBeenCalledOnce()
      expect(isSharedActivity(activity)).toBe(true)
    }
  })
})

describe('amounts typed in the currency being seen', () => {
  // €220 is $235.37, which splits into $117.69 and $117.68. Turning $117.68 back into euros gives €109.99.
  const euros: ActivityGroup = { ...plain, rates: { base: 'USD', setAt: '2026-12-20T00:00:00.000Z', values: { EUR: 0.93468, JPY: 161.73 } } }
  const dinner = (payerId: string) => convertTypedExpense({
    id: 'dinner', groupId: 'trip', title: 'Dinner', amount: 220, payerId, splitMethod: 'equal', shares: { me: 0, maya: 0 }, createdAt: '2026-12-21T10:00:00.000Z',
  }, 'EUR', 0.93468)

  it.each(['me', 'maya'])('shows half of €220 as €110 everywhere, and settles it with €110 (paid by %s)', async payerId => {
    const user = userEvent.setup()
    localStorage.setItem(VIEW_CURRENCY_KEY, JSON.stringify({ 'local:trip': 'EUR' }))
    openLocal(euros, [dinner(payerId)])
    expect(summary()).toHaveTextContent('€110.00')
    expect(summary()).toHaveTextContent('Total spent€220.00')
    expect(screen.getByRole('button', { name: 'Open Tokyo trip activity' })).toHaveTextContent('€110.00')
    expect(document.querySelector('.settlements-panel')).toHaveTextContent('€110.00')
    expect(document.querySelector('.members-panel')).toHaveTextContent(payerId === 'me' ? /\+€110\.00.*−€110\.00/ : /−€110\.00.*\+€110\.00/)
    expect(document.body).not.toHaveTextContent('€109.99')

    await user.click(document.querySelector<HTMLElement>('.settle-up-button')!)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Payment amount')).toHaveValue(110)
    expect(within(dialog).getByRole('status')).toHaveTextContent('This settles it in full')
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(saved().expenses[0]).toMatchObject({ kind: 'settlement', original: { currency: 'EUR', amount: 110 } })
    expect(document.querySelector('.members-panel')).not.toHaveTextContent('€110.00')
    expect(document.querySelector('.settle-up-button')).not.toBeInTheDocument()
  })

  it('shows someone who is in no expense yet as settled', () => {
    localStorage.setItem(VIEW_CURRENCY_KEY, JSON.stringify({ 'local:trip': 'EUR' }))
    openLocal(euros, [{ ...dinner('maya'), shares: { maya: 235.37 } }])
    expect(screen.getByRole('button', { name: 'Open Tokyo trip activity' })).toHaveTextContent('All settled up')
    expect(summary()).toHaveTextContent('€0.00')
    expect(document.querySelector('.settle-up-button')).not.toBeInTheDocument()
  })
})

describe('measuring use of other currencies', () => {
  const analytics = () => ({ track: vi.fn() })
  const tracked = (client: ReturnType<typeof analytics>) => client.track.mock.calls.filter(([event]) => event !== 'app_opened' && event !== 'live_activity_opened')
  const open = async (kind: string, group: ActivityGroup, expenses: Expense[], props: Parameters<typeof App>[0]) =>
    kind === 'live' ? openLive(group, expenses, undefined, props) : void openLocal(group, expenses, undefined, props)
  async function saveYenRate(user: UserEvent, rate: string) {
    await openOptions(user)
    const field = screen.getByLabelText(/Japanese yen/)
    await user.clear(field)
    await user.type(field, rate)
    await user.click(screen.getByRole('button', { name: 'Save rates' }))
  }

  it.each(['local', 'live'])('counts an expense saved in another currency, with nothing about it (%s)', async kind => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    await open(kind, plain, [hotel], { analyticsClient })
    await addYenTaxi(user)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(tracked(analyticsClient)).toContainEqual(['expense_added', kind, 'en'])
    expect(tracked(analyticsClient).filter(([event]) => event === 'foreign_expense_added')).toEqual([['foreign_expense_added', kind, 'en']])
  })

  it('counts several described expenses saved together once', async () => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    const draft = (title: string) => ({ status: 'ready' as const, title, amountCents: 240000, payerId: 'me', splitMethod: 'equal' as const, participantIds: ['me', 'maya'], exactSharesCents: [] })
    const aiExpenseClient = { parseBatch: vi.fn().mockResolvedValue({ status: 'ready_batch', drafts: [draft('Tea'), draft('Taxi')] }) } as unknown as NonNullable<Parameters<typeof App>[0]>['aiExpenseClient']
    openLocal(trip, [ramen, hotel], undefined, { aiExpenseClient, analyticsClient })
    await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
    await user.click(screen.getByRole('tab', { name: 'Describe' }))
    await user.type(screen.getByLabelText('Expense description'), 'I paid for tea and a taxi for Maya and me')
    await user.click(screen.getByRole('button', { name: /Create draft/ }))
    await user.click(await screen.findByRole('button', { name: 'Save 2 expenses' }))
    await waitFor(() => expect(saved().expenses).toHaveLength(4))
    expect(tracked(analyticsClient).filter(([event]) => event === 'foreign_expense_added')).toHaveLength(1)
  })

  it.each(['local', 'live'])('counts a payment made in another currency (%s)', async kind => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    await open(kind, trip, [ramen, hotel], { analyticsClient })
    await user.click(screen.getAllByRole('button', { name: 'Settle up' })[0])
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Currency, / }))
    await user.click(screen.getByRole('option', { name: 'Japanese yen' }))
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(tracked(analyticsClient)).toEqual([['settlement_recorded', kind, 'en'], ['foreign_settlement_recorded', kind, 'en']])
  })

  it('counts only the ordinary events for an expense and a payment in the main currency', async () => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    openLocal(plain, [hotel], undefined, { analyticsClient })
    await user.click(screen.getAllByRole('button', { name: 'Add expense' })[0])
    await user.type(screen.getByLabelText('Amount'), '12')
    await user.type(screen.getByLabelText('Description'), 'Misc')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    await waitFor(() => expect(saved().expenses).toHaveLength(2))
    await user.click(screen.getAllByRole('button', { name: 'Settle up' })[0])
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Record payment' }))
    await waitFor(() => expect(saved().expenses).toHaveLength(3))
    expect(tracked(analyticsClient)).toEqual([['expense_added', 'local', 'en'], ['settlement_recorded', 'local', 'en']])
  })

  it.each(['local', 'live'])('counts rates saved in activity options (%s)', async kind => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    await open(kind, trip, [ramen, hotel], { analyticsClient })
    await saveYenRate(user, '100')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(tracked(analyticsClient)).toEqual([['exchange_rate_changed', kind, 'en']])
  })

  it('does not count a rate changed while editing an expense', async () => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    openLocal(trip, [ramen, hotel], undefined, { analyticsClient })
    await user.click(screen.getByRole('button', { name: 'Edit Ramen dinner' }))
    await changeRate(user, '100')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(saved().groups[0].rates!.values.JPY).toBe(100))
    expect(tracked(analyticsClient)).toEqual([])
  })

  it('counts nothing when a Live activity rejects the save', async () => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    const live = await openLive(trip, [ramen, hotel], undefined, { analyticsClient })
    live.update.mockRejectedValue(new Error('offline'))
    await saveYenRate(user, '100')
    await waitFor(() => expect(live.update).toHaveBeenCalledOnce())
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Close/ }))
    await addYenTaxi(user)
    await waitFor(() => expect(live.update).toHaveBeenCalledTimes(2))
    expect(tracked(analyticsClient).map(([event]) => event)).not.toEqual(expect.arrayContaining([expect.stringMatching(/exchange_rate|expense_added/)]))
  })

  it.each(['local', 'live'])('counts each switch of the currency to see, but not picking the same one again (%s)', async kind => {
    const user = userEvent.setup()
    const analyticsClient = analytics()
    await open(kind, trip, [ramen, hotel], { analyticsClient })
    await seeAmountsIn(user, 'US dollar')
    expect(tracked(analyticsClient)).toEqual([])
    await seeAmountsIn(user, 'Japanese yen')
    await seeAmountsIn(user, 'Japanese yen')
    expect(tracked(analyticsClient)).toEqual([['view_currency_selected', kind, 'en']])
    await seeAmountsIn(user, 'US dollar')
    expect(tracked(analyticsClient)).toHaveLength(2)
  })
})
