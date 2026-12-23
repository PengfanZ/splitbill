import { describe, expect, it } from 'vitest'
import type { ActivityGroup, Expense, Member, PersistedState } from '../../domain/models'
import {
  addLocalExpense,
  addLocalExpenses,
  addLocalFriends,
  applyLocalExchangeRates,
  createActivityFriends,
  createLocalActivity,
  deleteLocalActivity,
  deleteLocalExpense,
  removeLocalFriend,
  updateLocalActivityCurrency,
  updateLocalExpense,
} from './activityState'

const maya: Member = { id: 'maya', name: 'Maya Chen', initials: 'MC', color: '#abc' }
const sam: Member = { id: 'sam', name: 'Sam', initials: 'S', color: '#def' }
const trip: ActivityGroup = { id: 'trip', name: 'Trip', emoji: '✦', memberIds: ['me', maya.id] }
const home: ActivityGroup = { id: 'home', name: 'Home', emoji: '⌂', memberIds: ['me', maya.id, sam.id] }
const dinner: Expense = {
  id: 'dinner',
  groupId: trip.id,
  title: 'Dinner',
  amount: 30,
  payerId: 'me',
  splitMethod: 'equal',
  shares: { me: 15, [maya.id]: 15 },
  createdAt: 'Today',
}
const state: PersistedState = {
  groups: [trip, home],
  friends: [maya, sam],
  expenses: [dinner],
  selectedGroupId: trip.id,
}

describe('local activity state operations', () => {
  it('applies rates to one activity and leaves the others alone', () => {
    const rates = { base: 'USD' as const, setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 100 } }
    const yen: Expense = { ...dinner, original: { currency: 'JPY', amount: 3000, savedAt: 'Today' } }
    const elsewhere: Expense = { ...yen, id: 'rent', groupId: home.id }
    const mixed: PersistedState = { ...state, groups: [{ ...trip, rates }, { ...home, rates }], expenses: [elsewhere, yen] }
    const updated = applyLocalExchangeRates(mixed, trip.id, { ...rates, values: { JPY: 150 } })
    expect(updated.groups).toEqual([{ ...trip, rates: { ...rates, values: { JPY: 150 } } }, mixed.groups[1]])
    expect(updated.expenses[0]).toBe(elsewhere)
    expect(updated.expenses[1]).toMatchObject({ id: 'dinner', amount: 20, shares: { me: 10, maya: 10 } })
    expect(applyLocalExchangeRates(mixed, 'missing', rates)).toBe(mixed)
  })
  it('rejects stale new splits atomically but retains original shares on historical edits', () => {
    const removed = removeLocalFriend(state, trip.id, maya.id)
    const newBill = { ...dinner, id: 'new' }
    expect(addLocalExpense(removed, newBill)).toBe(removed)
    expect(addLocalExpense(removed, { ...newBill, groupId: 'missing' })).toBe(removed)
    expect(addLocalExpenses(removed, [newBill])).toBe(removed)
    expect(addLocalExpenses(removed, [{ ...newBill, groupId: 'missing' }])).toBe(removed)
    expect(updateLocalExpense(removed, { ...dinner, title: 'New title' }).expenses[0].shares).toEqual(dinner.shares)
    expect(updateLocalExpense(removed, { ...dinner, groupId: 'missing' })).toBe(removed)
    expect(updateLocalExpense(removed, newBill)).toBe(removed)
    const original = { ...removed, expenses: [{ ...dinner, shares: { me: 30 } }] }
    expect(updateLocalExpense(original, dinner)).toBe(original)
  })
  it('removes friends only from this activity and preserves cross-activity records', () => {
    expect(removeLocalFriend(state, 'missing', sam.id)).toBe(state)
    expect(removeLocalFriend(state, trip.id, 'me')).toBe(state)
    expect(removeLocalFriend(state, trip.id, maya.id).groups[0].inactiveMemberIds).toEqual(['maya'])
    const withoutSam = removeLocalFriend(state, home.id, sam.id)
    expect(withoutSam.groups[1].memberIds).toEqual(['me', maya.id, sam.id])
    expect(withoutSam.groups[1].inactiveMemberIds).toEqual(['sam'])
    expect(withoutSam.friends).toBe(state.friends)
    expect(removeLocalFriend(withoutSam, home.id, sam.id)).toBe(withoutSam)
    expect(removeLocalFriend(state, home.id, sam.id, true)).toBe(state)
    expect(removeLocalFriend(withoutSam, home.id, sam.id, true).groups[1].inactiveMemberIds).toEqual([])
    expect(withoutSam.expenses).toBe(state.expenses)
    const withoutMaya = removeLocalFriend(state, home.id, maya.id)
    expect(withoutMaya.friends).toBe(state.friends)
    expect(withoutMaya.groups[0]).toBe(trip)
    const legacyReferences = { ...state, expenses: [{ ...dinner, groupId: 'legacy', payerId: sam.id }, { ...dinner, shares: { sam: 30 } }] }
    expect(removeLocalFriend(legacyReferences, home.id, sam.id).friends).toBe(state.friends)
    expect(removeLocalFriend({ ...state, expenses: [{ ...dinner, shares: { sam: 30 } }] }, home.id, sam.id).friends).toBe(state.friends)
  })
  it('creates activities and friends with complete relationships', () => {
    const friends = createActivityFriends(['Avery Stone'], 1)
    expect(friends[0]).toMatchObject({ name: 'Avery Stone', initials: 'AS' })

    const created = createLocalActivity(state, 'Cabin', ['Jordan Lee'])
    expect(created.groups).toHaveLength(3)
    expect(created.groups[2]).toMatchObject({ name: 'Cabin', memberIds: ['me', created.friends[2].id], currency: 'USD' })
    expect(created.selectedGroupId).toBe(created.groups[2].id)

    const yuanActivity = createLocalActivity(state, 'Shanghai', [], 'CNY')
    expect(yuanActivity.groups[2].currency).toBe('CNY')
  })

  it('updates currency only for an existing activity', () => {
    expect(updateLocalActivityCurrency(state, trip.id, 'EUR').groups).toEqual([
      { ...trip, currency: 'EUR' },
      home,
    ])
    expect(updateLocalActivityCurrency(state, 'missing', 'EUR')).toBe(state)
  })

  it('adds friends only to an existing activity', () => {
    const unchanged = addLocalFriends(state, 'missing', ['Jordan'])
    expect(unchanged).toBe(state)

    const updated = addLocalFriends(state, trip.id, ['Jordan'])
    const newFriend = updated.friends[2]
    expect(updated.groups[0].memberIds).toContain(newFriend.id)
    expect(updated.groups[1]).toBe(home)
  })

  it('adds, updates, and deletes expenses immutably', () => {
    const parking = { ...dinner, id: 'parking', title: 'Parking' }
    const added = addLocalExpense(state, parking)
    expect(added.expenses).toEqual([parking, dinner])

    const edited = { ...dinner, amount: 60 }
    expect(updateLocalExpense(added, edited).expenses).toEqual([parking, edited])
    expect(deleteLocalExpense(added, parking.id).expenses).toEqual([dinner])

    const tickets = { ...dinner, id: 'tickets', title: 'Tickets' }
    expect(addLocalExpenses(state, [parking, tickets]).expenses).toEqual([parking, tickets, dinner])
    expect(addLocalExpenses(state, [])).toBe(state)
  })

  it('deletes activity-owned data while preserving shared friends and selection', () => {
    const withoutTrip = deleteLocalActivity(state, trip.id)
    expect(withoutTrip).toEqual({ groups: [home], friends: [maya, sam], expenses: [], selectedGroupId: home.id })

    const withoutHome = deleteLocalActivity(state, home.id)
    expect(withoutHome).toEqual({ groups: [trip], friends: [maya], expenses: [dinner], selectedGroupId: trip.id })

    const noExplicitSelection = deleteLocalActivity({ ...state, selectedGroupId: null }, trip.id)
    expect(noExplicitSelection.selectedGroupId).toBe(home.id)

    expect(deleteLocalActivity({ groups: [], friends: [], expenses: [], selectedGroupId: null }, 'missing'))
      .toEqual({ groups: [], friends: [], expenses: [], selectedGroupId: null })
  })
})
