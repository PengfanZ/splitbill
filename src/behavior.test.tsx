import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { IDENTITY_KEY } from './data/identity'
import { parseState, STORAGE_KEY } from './data/storage'
import { calculateSettlements } from './domain/expenses'
import { CURRENT_USER } from './domain/members'
import type { ActivityGroup, Expense, Member, PersistedState } from './domain/models'
import { ExpenseModal } from './features/activity/ActivityModals'
import {
  CHANGELOG_SEEN_STORAGE_KEY,
  LATEST_CHANGELOG_ID,
} from './features/changelog/changelog'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#d6e8dc' }
const jordan: Member = { id: 'jordan', name: 'Jordan', initials: 'J', color: '#d8dde8' }
const sam: Member = { id: 'sam', name: 'Sam', initials: 'S', color: '#f6d5bd' }
const trip: ActivityGroup = { id: 'trip', name: 'Summer trip', emoji: '✦', memberIds: ['me', 'maya', 'jordan'] }

const realisticExpenses: Expense[] = [
  { id: 'dinner', groupId: 'trip', title: 'Dinner', amount: 90, payerId: 'me', splitMethod: 'equal', shares: { me: 30, maya: 30, jordan: 30 }, createdAt: 'Friday' },
  { id: 'taxi', groupId: 'trip', title: 'Taxi', amount: 30, payerId: 'maya', splitMethod: 'equal', shares: { me: 10, maya: 10, jordan: 10 }, createdAt: 'Saturday' },
  { id: 'hotel', groupId: 'trip', title: 'Hotel', amount: 120, payerId: 'jordan', splitMethod: 'exact', shares: { me: 40, maya: 30, jordan: 50 }, createdAt: 'Sunday' },
]

const persistedTrip: PersistedState = {
  groups: [trip],
  friends: [maya, jordan],
  expenses: realisticExpenses,
  selectedGroupId: trip.id,
}

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.setItem(IDENTITY_KEY, JSON.stringify(CURRENT_USER))
  localStorage.setItem(CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID)
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

describe('happy paths', () => {
  it('keeps local activities usable without offering web services in the iOS preview', async () => {
    document.documentElement.dataset.platform = 'ios'
    try {
      const user = userEvent.setup()
      const first = render(<App />)
      expect(screen.getByRole('button', { name: 'Create an activity' })).toBeVisible()
      expect(screen.queryByText('Join from a link')).toBeNull()
      expect(screen.queryByText('Join activity')).toBeNull()
      expect(screen.queryByText('Send feedback')).toBeNull()
      first.unmount()

      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedTrip))
      render(<App />)
      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(screen.queryByText('Start live activity')).toBeNull()
      expect(screen.getByText('Export share image')).toBeVisible()
    } finally {
      delete document.documentElement.dataset.platform
    }
  })

  it('shows a realistic three-person trip and recalculates correctly after deleting one expense', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedTrip))
    render(<App />)

    const summary = screen.getByLabelText('Activity summary')
    expect(within(summary).getByText('$240.00')).toBeVisible()
    expect(within(summary).getByText('$90.00')).toBeVisible()
    expect(summary.querySelector('.balance-card-balance')).toHaveTextContent('You’re owed$10.00')
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$10.00')
    expect(screen.getByText('Maya owes Jordan').closest('.balance-row')).toHaveTextContent('$30.00')
    expect(screen.getByText('Dinner')).toBeVisible()
    expect(screen.getByText('Taxi')).toBeVisible()
    expect(screen.getByText('Hotel')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Edit Hotel' }))
    await user.click(screen.getByRole('button', { name: 'Delete expense' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(within(summary).getByText('$120.00')).toBeVisible()
    expect(summary.querySelector('.balance-card-balance')).toHaveTextContent('You’re owed$50.00')
    expect(screen.queryByText('Hotel')).not.toBeInTheDocument()
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$10.00')
    expect(screen.getByText('Jordan owes You').closest('.balance-row')).toHaveTextContent('$40.00')
    await waitFor(() => expect(parseState(localStorage.getItem(STORAGE_KEY)).expenses).toHaveLength(2))
  })

  it('records, persists, and can undo a partial settlement without changing spending totals', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedTrip))
    render(<App />)

    const summary = screen.getByLabelText('Activity summary')
    expect(within(summary).getByText('$240.00')).toBeVisible()
    const originalDirection = screen.getByText('Maya owes You').closest('.balance-row') as HTMLElement
    expect(originalDirection).toHaveTextContent('$10.00')
    await user.click(within(originalDirection).getByRole('button', { name: 'Settle up' }))

    expect(screen.getByRole('heading', { name: 'Record a settlement' })).toBeVisible()
    expect(screen.getByLabelText('Maya pays You')).toBeVisible()
    await user.clear(screen.getByLabelText('Payment amount'))
    await user.type(screen.getByLabelText('Payment amount'), '5')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(screen.getByRole('status')).toHaveTextContent('Maya paid You $5.00. Remaining balances were recalculated.')
    expect(within(summary).getByText('$240.00')).toBeVisible()
    expect(within(summary).getByText('$90.00')).toBeVisible()
    expect(summary.querySelector('.balance-card-balance')).toHaveTextContent('You’re owed$5.00')
    expect(screen.getByText('Maya paid You')).toBeVisible()
    expect(screen.getByText('Settlement payment')).toBeVisible()
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$5.00')
    await waitFor(() => expect(parseState(localStorage.getItem(STORAGE_KEY)).expenses[0]).toMatchObject({
      kind: 'settlement',
      amount: 5,
      payerId: maya.id,
      shares: { me: 5 },
    }))

    await user.click(screen.getByRole('button', { name: 'Delete Maya payment to You' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByText('Maya paid You')).not.toBeInTheDocument()
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$10.00')
    expect(within(summary).getByText('$240.00')).toBeVisible()
    await waitFor(() => expect(parseState(localStorage.getItem(STORAGE_KEY)).expenses).toEqual(realisticExpenses))
  })

  it('creates an exact split paid by a friend and shows who the current user owes', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Create an activity' }))
    await user.type(screen.getByLabelText('Activity name'), 'Weekend')
    await user.type(screen.getByLabelText(/Add friends/), 'Maya')
    await user.click(screen.getByRole('button', { name: 'Create activity' }))
    await user.click(screen.getByRole('button', { name: 'Add expense' }))
    await user.type(screen.getByLabelText('Description'), 'Cabin')
    await user.type(screen.getByLabelText('Amount'), '100')
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    await user.click(screen.getByRole('button', { name: 'Paid by' }))
    await user.click(screen.getByRole('option', { name: 'Maya' }))
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    await user.type(screen.getByLabelText('You share'), '60')
    await user.type(screen.getByLabelText('Maya share'), '40')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    expect(screen.getByText('You owe Maya', { selector: '.balance-row b' }).closest('.balance-row')).toHaveTextContent('$60.00')
    expect(screen.getByLabelText('Activity summary').querySelector('.balance-card-balance')).toHaveTextContent('You owe$60.00')
    expect(screen.getByText('−$60.00', { selector: '.member-balance' })).toBeVisible()
    expect(screen.getByText('You owe $60.00')).toHaveClass('nav-balance--owe')
    expect(screen.getByText('Cabin')).toBeVisible()
  })

  it('keeps earlier splits unchanged when a friend joins and includes them in future expenses', async () => {
    const user = userEvent.setup()
    const originalExpense: Expense = {
      id: 'groceries',
      groupId: 'trip',
      title: 'Groceries',
      amount: 40,
      payerId: 'me',
      splitMethod: 'equal',
      shares: { me: 20, maya: 20 },
      createdAt: 'Monday',
    }
    const twoPersonTrip: PersistedState = {
      groups: [{ ...trip, memberIds: ['me', 'maya'] }],
      friends: [maya],
      expenses: [originalExpense],
      selectedGroupId: trip.id,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(twoPersonTrip))
    const { unmount } = render(<App />)

    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 2 people')).toBeVisible()
    expect(screen.getByLabelText('Activity summary').querySelector('.balance-card-balance')).toHaveTextContent('You’re owed$20.00')
    await user.click(screen.getAllByRole('button', { name: 'Add friend' })[0])
    expect(screen.getByText('Future expenses only')).toBeVisible()
    expect(screen.getByText('1 existing expense will stay unchanged.')).toBeVisible()
    await user.type(screen.getByLabelText(/Friend names/), 'Jordan')
    await user.click(screen.getByRole('button', { name: 'Add friends' }))

    expect(screen.getByRole('status')).toHaveTextContent('Jordan was added for future expenses. 1 earlier expense was left unchanged.')
    expect(screen.getByLabelText('Activity summary').querySelector('.balance-card-balance')).toHaveTextContent('You’re owed$20.00')
    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 2 people')).toBeVisible()
    await waitFor(() => {
      const saved = parseState(localStorage.getItem(STORAGE_KEY))
      expect(saved.expenses[0].shares).toEqual({ me: 20, maya: 20 })
    })

    await user.click(screen.getByRole('button', { name: 'Add expense' }))
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    await user.click(screen.getByRole('button', { name: 'Paid by' }))
    expect(screen.getByRole('option', { name: 'Jordan' })).toBeVisible()
    await user.keyboard('{Escape}')
    await user.type(screen.getByLabelText('Description'), 'Parking')
    await user.type(screen.getByLabelText('Amount'), '30')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 3 people')).toBeVisible()
    expect(screen.getByText('Jordan owes You').closest('.balance-row')).toHaveTextContent('$10.00')
    await waitFor(() => {
      const saved = parseState(localStorage.getItem(STORAGE_KEY))
      expect(saved.expenses.find(item => item.id === 'groceries')?.shares).toEqual({ me: 20, maya: 20 })
      expect(saved.expenses.find(item => item.title === 'Parking')?.shares).toEqual({ me: 10, maya: 10, [saved.friends[1].id]: 10 })
    })

    unmount()
    render(<App />)
    expect(screen.getByText('3 people · USD')).toBeVisible()
    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 2 people')).toBeVisible()
    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 3 people')).toBeVisible()
  })

  it('splits an expense equally among only the selected people', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...persistedTrip,
      expenses: [],
    } satisfies PersistedState))
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Add expense' }))
    await user.type(screen.getByLabelText('Description'), 'Museum tickets')
    await user.type(screen.getByLabelText('Amount'), '60')
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    await user.click(screen.getByLabelText('Include Jordan in equal split'))

    expect(screen.getByText('2 of 3 selected')).toBeVisible()
    expect(screen.getByText('$30.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 2 people')).toBeVisible()
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$30.00')
    expect(screen.queryByText('Jordan owes You')).not.toBeInTheDocument()
    await waitFor(() => {
      const savedExpense = parseState(localStorage.getItem(STORAGE_KEY)).expenses[0]
      expect(savedExpense.shares).toEqual({ me: 30, maya: 30 })
    })
  })

  it('lets the user explicitly update an older expense to include a newly added friend', async () => {
    const user = userEvent.setup()
    const originalExpense: Expense = {
      id: 'groceries',
      groupId: 'trip',
      title: 'Groceries',
      amount: 40,
      payerId: 'me',
      splitMethod: 'equal',
      shares: { me: 20, maya: 20 },
      createdAt: 'Monday',
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      groups: [trip],
      friends: [maya, jordan],
      expenses: [originalExpense, { ...originalExpense, id: 'other-expense', groupId: 'other', title: 'Unrelated expense' }],
      selectedGroupId: trip.id,
    } satisfies PersistedState))
    const { unmount } = render(<App />)

    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 2 people')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Edit Groceries' }))
    expect(screen.getByRole('heading', { name: 'Edit expense' })).toBeVisible()
    expect(screen.getByLabelText('Description')).toHaveValue('Groceries')
    expect(screen.getByLabelText('Amount')).toHaveValue(40)
    expect(screen.getByText('2 of 3 selected')).toBeVisible()
    expect(screen.getByLabelText('Include Jordan in equal split')).not.toBeChecked()
    expect(within(screen.getByRole('dialog')).getByText('$20.00')).toBeVisible()
    await user.click(screen.getByLabelText('Include Jordan in equal split'))
    expect(screen.getByText('3 of 3 selected')).toBeVisible()
    expect(screen.getByText('$13.33')).toBeVisible()
    expect(screen.getByText('Saving replaces this expense’s split using the selected people.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.getByRole('status')).toHaveTextContent('Groceries was updated. Splits and balances were recalculated.')
    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 3 people')).toBeVisible()
    expect(screen.getByText('Maya owes You').closest('.balance-row')).toHaveTextContent('$13.33')
    // The extra cent of $40 split three ways falls on Jordan for this expense, not on whoever is listed first.
    expect(screen.getByText('Jordan owes You').closest('.balance-row')).toHaveTextContent('$13.34')
    await waitFor(() => {
      const savedState = parseState(localStorage.getItem(STORAGE_KEY))
      const savedExpense = savedState.expenses.find(item => item.id === originalExpense.id)
      expect(savedExpense).toEqual({
        ...originalExpense,
        shares: { me: 13.33, maya: 13.33, jordan: 13.34 },
        updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      })
      expect(savedState.expenses.find(item => item.id === 'other-expense')?.title).toBe('Unrelated expense')
    })

    unmount()
    render(<App />)
    expect(screen.getByText((_, node) => node?.tagName === 'SMALL' && node.textContent === 'You paidSplit equally · 3 people')).toBeVisible()
    expect(screen.getByText('Jordan owes You')).toBeVisible()
  })
})

describe('edge cases', () => {
  it.each([
    ['0.01', [0, 0, 0.01]],
    ['0.02', [0, 0.01, 0.01]],
    ['10.00', [3.33, 3.33, 3.34]],
  ])('keeps an equal split of $%s exact down to the cent', async (amount, expectedShares) => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<ExpenseModal group={trip} members={[CURRENT_USER, maya, jordan]} onClose={vi.fn()} onSave={onSave} />)

    await user.type(screen.getByLabelText('Description'), 'Small charge')
    await user.type(screen.getByLabelText('Amount'), amount)
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    // Who pays the extra cents depends on the new expense's ID, so check the amounts, not who got which.
    const shares = onSave.mock.calls[0][0].shares as Record<string, number>
    expect(Object.keys(shares).sort()).toEqual(['jordan', 'maya', 'me'])
    expect(Object.values(shares).sort((a, b) => a - b)).toEqual(expectedShares)
    expect(Object.values(shares).reduce((sum, share) => sum + share, 0)).toBe(Number(amount))
  })

  it('previews the same share for the current user that it saves', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const extra = ['ana', 'ben', 'cy'].map(id => ({ id, name: id, initials: id, color: '#eee' }))
    const group = { ...trip, memberIds: [...trip.memberIds, ...extra.map(member => member.id)] }
    render(<ExpenseModal group={group} members={[CURRENT_USER, maya, jordan, ...extra]} currentMemberId="me" onClose={vi.fn()} onSave={onSave} />)

    await user.type(screen.getByLabelText('Description'), 'Dinner')
    // Each amount leaves 3 extra cents for 6 people, so a preview that picked people differently from the save would show.
    for (const [index, amount] of ['100.05', '100.11', '100.17', '100.23', '100.29', '100.35', '100.41', '100.47'].entries()) {
      await user.clear(screen.getByLabelText('Amount'))
      await user.type(screen.getByLabelText('Amount'), amount)
      const preview = screen.getByText(/^you lent /).textContent
      await user.click(screen.getByRole('button', { name: 'Save expense' }))

      const saved = onSave.mock.calls[index][0] as Expense
      expect(preview).toBe(`you lent $${(Number(amount) - saved.shares.me).toFixed(2)}`)
    }
  })

  it('keeps an older expense’s split when an edit leaves its amount and people alone', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    // Saved before extra cents were picked per expense, when the first person always paid them.
    const older: Expense = { id: 'groceries', groupId: 'trip', title: 'Grocries', amount: 40, payerId: 'me', splitMethod: 'equal', shares: { me: 13.34, maya: 13.33, jordan: 13.33 }, createdAt: 'Monday' }
    render(<ExpenseModal group={trip} members={[CURRENT_USER, maya, jordan]} expense={older} currentMemberId="me" onClose={vi.fn()} onSave={onSave} />)

    expect(screen.getByText('you lent $26.66')).toBeVisible()
    await user.clear(screen.getByLabelText('Description'))
    await user.type(screen.getByLabelText('Description'), 'Groceries')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Groceries', shares: { me: 13.34, maya: 13.33, jordan: 13.33 } }))
  })

  it('explains when an equal split leaves extra cents for some people', async () => {
    const user = userEvent.setup()
    const note = 'This doesn’t split evenly, so some people pay $0.01 more, picked at random.'
    const extra = ['ana', 'ben', 'cy'].map(id => ({ id, name: id, initials: id, color: '#eee' }))
    const group = { ...trip, memberIds: [...trip.memberIds, ...extra.map(member => member.id)] }
    render(<ExpenseModal group={group} members={[CURRENT_USER, maya, jordan, ...extra]} currentMemberId="me" onClose={vi.fn()} onSave={vi.fn()} />)

    expect(screen.queryByText(note)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Amount'), '60')
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '100')
    expect(screen.getByText(note)).toBeVisible()
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    expect(screen.getByText(note)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    expect(screen.queryByText(note)).not.toBeInTheDocument()
  })

  it('accepts the floating-point exact split 0.10 + 0.20 for a 0.30 expense', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<ExpenseModal group={trip} members={[CURRENT_USER, maya]} onClose={vi.fn()} onSave={onSave} />)

    await user.type(screen.getByLabelText('Description'), 'Tiny split')
    await user.type(screen.getByLabelText('Amount'), '0.30')
    await user.click(screen.getByRole('button', { name: /^Split Equally/ }))
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    await user.type(screen.getByLabelText('You share'), '0.10')
    await user.type(screen.getByLabelText('Maya share'), '0.20')

    expect(screen.getByRole('button', { name: 'Save expense' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ shares: { me: 0.1, maya: 0.2 } }))
  })

  it('settles multiple debtors without creating or losing a cent', () => {
    const members = [CURRENT_USER, maya, jordan, sam]
    const expenses: Expense[] = [
      { id: 'a', groupId: 'trip', title: 'Rental', amount: 100, payerId: 'me', splitMethod: 'exact', shares: { me: 25, maya: 25, jordan: 25, sam: 25 }, createdAt: 'Today' },
      { id: 'b', groupId: 'trip', title: 'Fuel', amount: 30, payerId: 'maya', splitMethod: 'exact', shares: { me: 10, maya: 10, jordan: 10, sam: 0 }, createdAt: 'Today' },
    ]

    const settlements = calculateSettlements(members, expenses)
    const totalSettledCents = settlements.reduce((sum, settlement) => sum + Math.round(settlement.amount * 100), 0)

    expect(settlements).toEqual([
      { from: maya, to: CURRENT_USER, amount: 5 },
      { from: jordan, to: CURRENT_USER, amount: 35 },
      { from: sam, to: CURRENT_USER, amount: 25 },
    ])
    expect(totalSettledCents).toBe(6500)
    expect(settlements.every(settlement => Number.isInteger(settlement.amount * 100) && settlement.amount > 0)).toBe(true)
  })
})
