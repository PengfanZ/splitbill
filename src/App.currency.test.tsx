import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { IDENTITY_KEY } from './data/identity'
import { parseState, STORAGE_KEY } from './data/storage'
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

function openLocal(group: ActivityGroup, expenses: Expense[], client = ratesClient()) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ groups: [group], friends: [maya], expenses, selectedGroupId: group.id }))
  render(<App ratesClient={client} />)
  return client
}

async function openLive(group: ActivityGroup, expenses: Expense[], client = ratesClient()) {
  let record = { code: credentials.code, revision: 1, snapshot: createSharedActivity(group, [CURRENT_USER, maya], expenses), updatedAt: '2026-12-22T00:00:00.000Z' }
  const live = {
    create: vi.fn(),
    load: vi.fn(async () => record),
    poll: vi.fn(),
    update: vi.fn(async (_: unknown, snapshot: SharedActivity) => (record = { ...record, revision: record.revision + 1, snapshot })),
  }
  window.history.replaceState(null, '', new URL(buildLiveActivityUrl(credentials, 'https://pengfanz.github.io/splitbill/')).hash)
  render(<App liveActivityClient={live as unknown as LiveActivityClient} ratesClient={client} />)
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
