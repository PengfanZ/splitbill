import type { ActivityGroup, Expense, Member } from '../domain/models'

export type OneCurrencyActivity = {
  name: string
  group: ActivityGroup
  members: Member[]
  expenses: Expense[]
}

const me: Member = { id: 'me', name: 'Alex', initials: 'A', color: '#ead1b9' }
const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#d6e8dc' }
const leo: Member = { id: 'leo', name: 'Leo', initials: 'L', color: '#f6d5bd' }
const ana: Member = { id: 'ana', name: 'Ana', initials: 'A', color: '#d8dde8' }

/** Activities as they were stored before an activity could hold several currencies. */
export const ONE_CURRENCY_ACTIVITIES: OneCurrencyActivity[] = [
  {
    // Saved before activities had a currency at all, so it reads as US dollars.
    name: 'legacy-usd',
    group: { id: 'cabin', name: 'Cabin weekend', emoji: '✦', memberIds: ['me', 'maya', 'leo'] },
    members: [me, maya, leo],
    expenses: [
      { id: 'groceries', groupId: 'cabin', title: 'Groceries', amount: 96.4, payerId: 'maya', splitMethod: 'equal', shares: { me: 32.14, maya: 32.13, leo: 32.13 }, createdAt: '2026-07-04T21:20:00.000Z' },
      { id: 'cabin-stay', groupId: 'cabin', title: 'Cabin', amount: 360, payerId: 'leo', splitMethod: 'equal', shares: { me: 120, maya: 120, leo: 120 }, createdAt: '2026-07-03T20:00:00.000Z' },
      { id: 'old-gas', groupId: 'cabin', title: 'Gas', amount: 45.5, payerId: 'me', splitMethod: 'equal', shares: { me: 22.75, leo: 22.75 }, createdAt: 'Just now' },
    ],
  },
  {
    name: 'cny-exact-categories-payment',
    group: {
      id: 'chengdu', name: '成都, "吃喝"', emoji: '☀', memberIds: ['me', 'maya', 'leo'], currency: 'CNY',
      categories: [{ id: 'food', name: 'Food & drinks', color: '#e48e7e' }, { id: 'hotpot', name: '火锅', color: '#d1aa55' }],
    },
    members: [me, maya, leo],
    expenses: [
      { id: 'payment', groupId: 'chengdu', title: 'Settlement payment', amount: 80, payerId: 'maya', splitMethod: 'exact', shares: { me: 80 }, createdAt: '2026-10-03T12:00:00.000Z', kind: 'settlement' },
      { id: 'hotpot-dinner', groupId: 'chengdu', title: '火锅', amount: 428.6, payerId: 'me', splitMethod: 'exact', shares: { me: 128.6, maya: 180, leo: 120 }, createdAt: '2026-10-02T12:30:00.000Z', categoryId: 'hotpot' },
      { id: 'tea', groupId: 'chengdu', title: 'Tea, snacks', amount: 66, payerId: 'leo', splitMethod: 'equal', shares: { me: 22, maya: 22, leo: 22 }, createdAt: '2026-10-02T07:10:00.000Z', categoryId: null },
    ],
  },
  {
    name: 'jpy-edited-backdated',
    group: { id: 'kyoto', name: 'Kyoto', emoji: '✈', memberIds: ['me', 'maya'], currency: 'JPY' },
    members: [me, maya],
    expenses: [
      { id: 'ryokan', groupId: 'kyoto', title: 'Ryokan', amount: 48000, payerId: 'me', splitMethod: 'equal', shares: { me: 24000, maya: 24000 }, createdAt: '2026-11-20T03:00:00.000Z', updatedAt: '2026-11-22T09:15:00.000Z', categoryId: 'stay' },
      { id: 'bus', groupId: 'kyoto', title: 'Bus pass', amount: 1101, payerId: 'maya', splitMethod: 'equal', shares: { me: 550.5, maya: 550.5 }, createdAt: '2026-11-21T04:00:00.000Z', paidAt: '2026-11-19T01:30:00.000Z', categoryId: 'transport' },
    ],
  },
  {
    name: 'eur-removed-friend',
    group: { id: 'lisbon', name: 'Lisbon', emoji: '◒', memberIds: ['me', 'leo', 'ana'], inactiveMemberIds: ['ana'], currency: 'EUR' },
    members: [me, leo, ana],
    expenses: [
      { id: 'tram', groupId: 'lisbon', title: 'Tram', amount: 9, payerId: 'me', splitMethod: 'equal', shares: { me: 4.5, leo: 4.5 }, createdAt: '2026-12-02T10:00:00.000Z', categoryId: 'transport' },
      { id: 'dinner', groupId: 'lisbon', title: 'Dinner', amount: 100, payerId: 'ana', splitMethod: 'equal', shares: { me: 33.34, leo: 33.33, ana: 33.33 }, createdAt: '2026-12-01T20:45:00.000Z', categoryId: 'food' },
    ],
  },
]
