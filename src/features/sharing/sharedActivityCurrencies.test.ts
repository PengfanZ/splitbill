import { describe, expect, it } from 'vitest'
import { EMPTY_STATE } from '../../data/storage'
import { convertTypedExpense } from '../../domain/exchange'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, Expense, Member } from '../../domain/models'
import { createSharedActivity, isSharedActivity, saveSharedActivityCopy, type SharedActivity } from './sharedActivity'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const createdAt = '2026-12-22T01:00:00.000Z'
const group: ActivityGroup = {
  id: 'trip', name: 'Trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD',
  rates: { base: 'USD', setAt: createdAt, values: { JPY: 161.74, EUR: 0.93472 } },
}
const train = convertTypedExpense({
  id: 'train', groupId: 'trip', title: 'Train', amount: 55000, payerId: 'me', splitMethod: 'exact', shares: { me: 15000, maya: 40000 }, createdAt,
}, 'JPY', 161.74)

type Plain = Record<string, unknown>
/** The same activity with some of its fields replaced by values its type wouldn't allow. */
function changed({ groupFields = {}, rates = {}, expense = {}, original = {} }: { groupFields?: Plain; rates?: Plain; expense?: Plain; original?: Plain }) {
  return {
    ...createSharedActivity(group, [CURRENT_USER, maya], []),
    group: { ...group, rates: { ...group.rates, ...rates }, ...groupFields },
    expenses: [{ ...train, original: { ...train.original, ...original }, ...expense }],
  }
}

describe('shared activities with several currencies', () => {
  it('accepts rates and typed amounts, and still accepts activities without them', () => {
    expect(isSharedActivity(changed({}))).toBe(true)
    expect(isSharedActivity(changed({ expense: { original: undefined }, groupFields: { rates: undefined } }))).toBe(true)
  })

  it.each<[string, Parameters<typeof changed>[0]]>([
    ['an unknown main currency for the rates', { rates: { base: 'XYZ' } }],
    ['an unreadable time for the rates', { rates: { setAt: 'yesterday' } }],
    ['a rate for an unknown currency', { rates: { values: { JPY: 161.74, XYZ: 2 } } }],
    ['a rate for the main currency itself', { rates: { values: { JPY: 161.74, USD: 1 } } }],
    ['a zero rate', { rates: { values: { JPY: 161.74, EUR: 0 } } }],
    ['a negative rate', { rates: { values: { JPY: 161.74, EUR: -1 } } }],
    ['an enormous rate', { rates: { values: { JPY: 161.74, EUR: 1_000_001 } } }],
    ['a rate that is not a number', { rates: { values: { JPY: 161.74, EUR: '0.93' } } }],
    ['an unknown typed currency', { original: { currency: 'XYZ' } }],
    ['a typed amount of zero', { original: { amount: 0, shares: undefined } }],
    ['an oversized typed amount', { original: { amount: 1_000_000_001, shares: undefined } }],
    ['an unreadable save time', { original: { savedAt: 'yesterday' } }],
    ['a typed share for someone outside the activity', { original: { shares: { stranger: 55000 } } }],
    ['typed shares that do not add up', { original: { shares: { me: 15000, maya: 39999 } } }],
    ['a negative typed share', { original: { shares: { me: -1000, maya: 56000 } } }],
    ['a typed amount without a rate', { rates: { values: { EUR: 0.93472 } } }],
    ['a typed amount without any rates', { groupFields: { rates: undefined } }],
    ['a typed amount in the main currency', { original: { currency: 'USD' } }],
    ['a main currency changed by an older version', { groupFields: { currency: 'GBP' } }],
  ])('rejects %s', (_, fields) => {
    expect(isSharedActivity(changed(fields))).toBe(false)
  })

  it('accepts a typed amount left behind by an older version, whatever the rates are', () => {
    const edited = { updatedAt: '2026-12-23T01:00:00.000Z' }
    expect(isSharedActivity(changed({ expense: edited, groupFields: { rates: undefined } }))).toBe(true)
    expect(isSharedActivity(changed({ expense: edited, groupFields: { currency: 'GBP' } }))).toBe(true)
  })

  it('reads an activity without a currency as US dollars', () => {
    expect(isSharedActivity(changed({ groupFields: { currency: undefined } }))).toBe(true)
  })

  it('points typed shares at the right people in a saved copy', () => {
    const dinner: Expense = { ...train, id: 'dinner', splitMethod: 'equal', shares: { me: 20, maya: 20 }, amount: 40, original: { currency: 'JPY', amount: 6470, savedAt: createdAt } }
    const cash: Expense = { ...train, id: 'cash', original: undefined }
    const activity: SharedActivity = createSharedActivity(group, [CURRENT_USER, maya], [train, dinner, cash])
    const copy = saveSharedActivityCopy(EMPTY_STATE, activity, 'maya')
    const sender = copy.friends[0].id
    expect(copy.groups[0].rates).toEqual(group.rates)
    expect(copy.expenses[0].original).toEqual({ currency: 'JPY', amount: 55000, shares: { [sender]: 15000, me: 40000 }, savedAt: createdAt })
    expect(copy.expenses[1].original).toEqual(dinner.original)
    expect(copy.expenses[2].original).toBeUndefined()
  })
})
