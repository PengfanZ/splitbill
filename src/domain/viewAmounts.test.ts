import { describe, expect, it } from 'vitest'
import type { CurrencyCode } from './currency'
import { convertTypedExpense, settlementFillAmount, settlementMainAmount, withOriginal, type CurrencyView } from './exchange'
import { calculateMemberBalance, calculateSettlements, createEqualShares, createSettlementPayment } from './expenses'
import type { ActivityGroup, ExchangeRates, Expense, Member } from './models'
import { balancesInView, debtInView, expenseInView, expenseNetInView, settlementsInView, totalInView } from './viewAmounts'

const values = { EUR: 0.93468, JPY: 161.73 }
const rates: ExchangeRates = { base: 'USD', setAt: '2026-12-20T00:00:00.000Z', values }
const ids = ['me', 'maya', 'leo', 'ken']
const people: Member[] = ids.map(id => ({ id, name: id, initials: id[0], color: '#aaa' }))
const trip: ActivityGroup = { id: 'trip', name: 'Trip', emoji: '✈', memberIds: ids, currency: 'USD', rates }
const euros: CurrencyView = { main: 'USD', currency: 'EUR', rate: values.EUR }
const yen: CurrencyView = { main: 'USD', currency: 'JPY', rate: values.JPY }
const dollars: CurrencyView = { main: 'USD', currency: 'USD', rate: 1 }

let minute = 0
const at = () => new Date(Date.UTC(2026, 11, 21, 0, minute++)).toISOString()
function spent(amount: number, currency: CurrencyCode, payerId: string, members: string[], id = `expense-${minute}`): Expense {
  const typed: Expense = { id, groupId: 'trip', title: id, amount, payerId, splitMethod: 'equal', shares: createEqualShares(members.map(member => ({ id: member })), amount, id), createdAt: at() }
  return currency === 'USD' ? typed : convertTypedExpense(typed, currency, values[currency as 'EUR'])
}
const debtOf = (expenses: Expense[], from: string, to: string) => calculateSettlements(people, expenses).find(debt => debt.from.id === from && debt.to.id === to)!
/** A payment of the whole debt, in the main currency. */
const paidOff = (expenses: Expense[], from: string, to: string) => {
  const debt = debtOf(expenses, from, to)
  return createSettlementPayment('trip', debt, debt.amount, `paid-${minute}`, at())
}
const balances = (expenses: Expense[], view: CurrencyView) => Object.fromEntries(balancesInView(expenses, view))
const payments = (expenses: Expense[], view: CurrencyView) => settlementsInView(people, expenses, view).map(({ settlement, shown }) => `${settlement.from.id} -> ${settlement.to.id} ${shown}`)

describe('amounts typed in the currency being seen', () => {
  it('halves €220 into €110, although the stored $117.68 converts back to €109.99', () => {
    const dinner = spent(220, 'EUR', 'me', ['me', 'maya'])
    expect(Object.values(dinner.shares).sort()).toEqual([117.68, 117.69])
    expect(Math.round(117.68 * values.EUR * 100) / 100).toBe(109.99)
    expect(balances([dinner], euros)).toEqual({ me: 110, maya: -110 })
    expect(payments([dinner], euros)).toEqual(['maya -> me 110'])
    expect(expenseInView(dinner, euros)).toEqual({ amount: 220, shares: { me: 110, maya: 110 } })
  })

  it('gives leftover cents, or whole yen, to someone, so what people owe adds up to what is owed', () => {
    const dinner = spent(100, 'EUR', 'me', ['me', 'maya', 'leo'])
    const { me, maya, leo } = balances([dinner], euros)
    expect([-maya, -leo].every(owed => owed === 33.33 || owed === 33.34)).toBe(true)
    expect(me).toBeCloseTo(-maya - leo, 10)

    const ramen = spent(10000, 'JPY', 'me', ['me', 'maya', 'leo'])
    expect(Object.values(expenseInView(ramen, yen).shares).sort()).toEqual([3333, 3333, 3334])
    expect(Object.values(expenseInView(spent(1000.5, 'JPY', 'me', ['me', 'maya']), yen).shares)).toEqual([500.25, 500.25])
  })

  it('uses the shares that were typed in an exact split', () => {
    const typed: Expense = { id: 'exact', groupId: 'trip', title: 'Dinner', amount: 20, payerId: 'me', splitMethod: 'exact', shares: { me: 0, maya: 12.35, leo: 7.65 }, createdAt: at() }
    const dinner = convertTypedExpense(typed, 'EUR', values.EUR)
    expect(expenseInView(dinner, euros)).toEqual({ amount: 20, shares: { me: 0, maya: 12.35, leo: 7.65 } })
    expect(balances([dinner], euros)).toEqual({ me: 20, maya: -12.35, leo: -7.65 })
  })

  it('converts everything else, including an amount an older version of Tally edited', () => {
    const hotel = spent(100, 'USD', 'maya', ['me', 'maya'])
    const dinner = spent(220, 'EUR', 'me', ['me', 'maya'])
    expect(balances([hotel], euros)).toEqual({ maya: 46.73, me: -46.73 })
    expect(balances([hotel, dinner], euros)).toEqual({ maya: -63.27, me: 63.27 })
    expect(totalInView([hotel, dinner], euros)).toBeCloseTo(313.468, 10)
    const edited: Expense = { ...dinner, amount: 100, shares: { me: 50, maya: 50 }, updatedAt: at() }
    expect(expenseInView(edited, euros).amount).toBeCloseTo(93.468, 10)
    expect(expenseInView(dinner, yen).amount).toBeCloseTo(235.37 * values.JPY, 10)
  })

  it('rounds what one expense means for someone once, the same for lending and owing', () => {
    // $6.95 is ¥1,124.0235; at this rate it is ¥1,122.496, which would become ¥1,123 if it were rounded to cents first.
    const view: CurrencyView = { main: 'USD', currency: 'JPY', rate: 1122.496 / 6.95 }
    const lunch = spent(13.9, 'USD', 'me', ['me', 'maya'])
    expect(expenseNetInView('me', lunch, view)).toBe(1122)
    expect(expenseNetInView('maya', lunch, view)).toBe(-1122)
    expect(expenseNetInView('maya', spent(5, 'USD', 'me', ['me', 'maya']), { ...view, rate: 161 })).toBe(-403)
    expect(expenseNetInView('me', spent(5, 'USD', 'me', ['me', 'maya']), { ...view, rate: 161 })).toBe(403)
    expect(expenseNetInView('leo', lunch, view)).toBe(0)
    expect(expenseNetInView('me', lunch, dollars)).toBe(6.95)
  })

  it('leaves out people who are in no expense', () => {
    expect(settlementsInView(people, [spent(220, 'EUR', 'me', ['me', 'maya'])], euros)).toHaveLength(1)
    expect(balancesInView([], euros).size).toBe(0)
  })

  it('is the stored amounts in the main currency', () => {
    const expenses = [spent(100, 'USD', 'maya', ids), spent(220, 'EUR', 'me', ids)]
    expect(expenseInView(expenses[1], dollars)).toBe(expenses[1])
    for (const id of ids) expect(balancesInView(expenses, dollars).get(id)).toBe(Math.round(calculateMemberBalance(id, expenses) * 100) / 100)
    expect(settlementsInView(people, expenses, dollars)).toEqual(calculateSettlements(people, expenses).map(settlement => ({ settlement, shown: settlement.amount })))
  })
})

describe('payments in a chosen currency', () => {
  it('takes a payment off as it was typed', () => {
    const dinner = spent(220, 'EUR', 'me', ['me', 'maya'])
    const debt = debtOf([dinner], 'maya', 'me')
    const payment = withOriginal(createSettlementPayment('trip', debt, settlementMainAmount(60, 110, debt.amount, values.EUR), 'part', at()), 'EUR', 60)
    expect(balances([payment, dinner], euros)).toEqual({ me: 50, maya: -50 })
  })

  it('leaves nothing after a debt in euros is paid in dollars, now or in the next expense', () => {
    const dinner = spent(220, 'EUR', 'me', ['me', 'maya'])
    const payment = paidOff([dinner], 'maya', 'me')
    expect(balances([payment, dinner], euros)).toEqual({ me: 0, maya: 0 })
    expect(payments([payment, dinner], euros)).toEqual([])
    const coffee = spent(20, 'EUR', 'me', ['me', 'maya'])
    expect(balances([coffee, payment, dinner], euros)).toEqual({ me: 10, maya: -10 })
  })

  it('shows payments that add up to each person’s balance, when one person pays several', () => {
    const expenses = [spent(220, 'EUR', 'maya', ['me', 'maya']), spent(50, 'EUR', 'leo', ['me', 'leo'])]
    expect(balances(expenses, euros)).toEqual({ maya: 110, me: -135, leo: 25 })
    expect(payments(expenses, euros)).toEqual(['me -> maya 110', 'me -> leo 25'])
    expect(balances([paidOff(expenses, 'me', 'maya'), ...expenses], euros)).toEqual({ maya: 0, me: -25, leo: 25 })
  })

  it('is settled when friends take turns paying the same amount', () => {
    // €15 is $16.05, so each time one of them owes $8.02 or $8.03, but always €7.50.
    let expenses: Expense[] = []
    for (let turn = 0; turn < 12 || Math.abs(calculateMemberBalance('me', expenses)) < 0.005; turn += 2) {
      expenses = [spent(15, 'EUR', 'me', ['me', 'maya'], `coffee-${turn}`), spent(15, 'EUR', 'maya', ['me', 'maya'], `coffee-${turn + 1}`), ...expenses]
    }
    expect(calculateSettlements(people, expenses)).not.toEqual([])
    expect(balances(expenses, euros)).toEqual({ me: 0, maya: 0 })
    expect(payments(expenses, euros)).toEqual([])
  })

  it('never suggests a payment the wrong way when someone is within a cent of settled', () => {
    const view: CurrencyView = { main: 'USD', currency: 'EUR', rate: 7.02 }
    const enter = (id: string, payerId: string, amount: number, shares?: number[]) => convertTypedExpense({
      ...spent(amount, 'USD', payerId, ids, id), ...(shares ? { splitMethod: 'exact' as const, shares: Object.fromEntries(ids.map((member, index) => [member, shares[index]])) } : {}),
    }, 'EUR', 7.02)
    const expenses = [
      enter('e2683-0', 'maya', 145), enter('e2683-1', 'maya', 168.15, [69.52, 80.24, 18.34, 0.05]), enter('e2683-2', 'me', 134, [95.72, 28.88, 2.65, 6.75]),
      enter('e2683-3', 'me', 51), enter('e2683-4', 'leo', 93.35),
    ]
    // In dollars Leo owes a cent; in euros he is owed two.
    expect(calculateMemberBalance('leo', expenses)).toBeCloseTo(-0.01, 10)
    expect(balances(expenses, view)).toMatchObject({ leo: 0.02 })
    expect(payments(expenses, view)).toEqual(['me -> maya 52.58', 'ken -> maya 79.12', 'ken -> leo 0.02'])
  })

  it('suggests what an activity kept only in that currency would', () => {
    let seed = 11
    const random = (limit: number) => (seed = seed * 48271 % 2147483647) % limit
    for (let round = 0; round < 1500; round += 1) {
      const rate = [0.93468, 0.9, 1.07, 7.02, 0.0062, 18.4][random(6)]
      const members = ids.slice(0, 2 + random(3))
      const typed: Expense[] = Array.from({ length: 1 + random(6) }, (_, index) => {
        const cents = random(3) ? 100 * (1 + random(300)) : 1 + random(30000)
        const id = `${round}-${index}`
        if (random(3)) return { ...spent(cents / 100, 'USD', members[random(members.length)], members, id) }
        const first = random(cents + 1)
        return { ...spent(cents / 100, 'USD', members[random(members.length)], members.slice(0, 2), id), splitMethod: 'exact', shares: { [members[0]]: first / 100, [members[1]]: (cents - first) / 100 } }
      })
      const stored = typed.map(expense => convertTypedExpense(expense, 'EUR', rate))
      const wanted = calculateSettlements(people, typed).map(({ from, to, amount }) => `${from.id} -> ${to.id} ${amount}`)
      const view: CurrencyView = { main: 'USD', currency: 'EUR', rate }
      if (calculateSettlements(people, stored).length) expect(payments(stored, view)).toEqual(wanted)
      expect(settlementsInView(people, stored, view).every(({ settlement }) => settlement.amount > 0)).toBe(true)
    }
  })

  it('suggests payments that add up to every balance, and clears them in every currency however they are paid', () => {
    let seed = 23
    const random = (limit: number) => (seed = seed * 48271 % 2147483647) % limit
    for (let round = 0; round < 1500; round += 1) {
      const people2to4 = ids.slice(0, 2 + random(3))
      const expenses = Array.from({ length: 1 + random(7) }, () => {
        const currency = (['USD', 'EUR', 'JPY'] as const)[random(3)]
        const amount = currency === 'JPY' ? 100 + random(50000) : (100 + random(50000)) / 100
        return spent(amount, currency, people2to4[random(people2to4.length)], people2to4.slice(0, 2 + random(people2to4.length - 1)))
      })
      for (const view of [dollars, euros, yen]) {
        const net = new Map([...balancesInView(expenses, view)].map(([id, balance]) => [id, Math.round(balance * 100)]))
        for (const { settlement, shown } of settlementsInView(people, expenses, view)) {
          net.set(settlement.from.id, net.get(settlement.from.id)! + Math.round(shown * 100))
          net.set(settlement.to.id, net.get(settlement.to.id)! - Math.round(shown * 100))
        }
        expect([...net.values()].every(left => left === 0)).toBe(true)
      }

      // Each payment is made in a currency picked at random, one after another, as people would.
      let paid = expenses
      for (let count = 0; count < 12; count += 1) {
        const view = [dollars, euros, yen][random(3)]
        const [next] = settlementsInView(people, paid, view)
        if (!next) continue
        const { settlement, shown } = next
        const payment = createSettlementPayment('trip', settlement, settlement.amount, `paid-${minute}`, at())
        paid = [view === dollars ? payment : withOriginal(payment, view.currency, settlementFillAmount(shown, view.currency)), ...paid]
      }
      for (const view of [dollars, euros, yen]) {
        expect([...balancesInView(paid, view).values()].every(balance => balance === 0)).toBe(true)
      }
    }
  })

  it('reads entries without a readable time first', () => {
    const dinner = { ...spent(220, 'EUR', 'me', ['me', 'maya']), createdAt: 'unknown' }
    const readable = { ...dinner, original: { ...dinner.original!, savedAt: 'unknown' } }
    expect(balances([paidOff([readable], 'maya', 'me'), readable], euros)).toEqual({ me: 0, maya: 0 })
  })

  it('stays exact in one currency, close in several, and at zero once everything is paid', () => {
    let seed = 7
    const random = (limit: number) => (seed = seed * 48271 % 2147483647) % limit
    for (let round = 0; round < 150; round += 1) {
      const single = round % 2 === 0
      const view = round % 3 === 0 ? yen : euros
      const expenses = Array.from({ length: 1 + random(8) }, () => {
        const members = ids.slice(0, 2 + random(3))
        const currency = single ? view.currency : (['USD', 'EUR', 'JPY'] as const)[random(3)]
        return spent(currency === 'JPY' ? 100 + random(50000) : (100 + random(50000)) / 100, currency, members[random(members.length)], members)
      })
      const shown = balancesInView(expenses, view)
      const step = view.currency === 'JPY' ? 1 : 0.01
      if (single) expect([...shown.values()].reduce((sum, value) => sum + value, 0)).toBeCloseTo(0, 6)
      for (const [id, value] of shown) expect(Math.abs(value - calculateMemberBalance(id, expenses) * view.rate)).toBeLessThanOrEqual(expenses.length * Math.max(step, 0.01 * view.rate) + step)

      let paid = expenses
      for (const { settlement, shown: suggested } of settlementsInView(people, expenses, view)) {
        const full = settlementFillAmount(suggested, view.currency)
        const amount = settlementMainAmount(full, full, settlement.amount, view.rate)
        paid = [withOriginal(createSettlementPayment('trip', settlement, amount, `paid-${minute}`, at()), view.currency, full), ...paid]
      }
      expect([...balancesInView(paid, view).values()].every(value => value === 0)).toBe(true)
    }
  })
})

describe('what one person owes another', () => {
  const dinner = spent(220, 'EUR', 'me', ['me', 'maya'])
  const activity = { group: trip, expenses: [dinner] }
  const debt = debtOf([dinner], 'maya', 'me')

  it('is the same in the currency that was typed, whatever the rate', () => {
    expect(debtInView(activity, people, debt, euros)).toEqual({ owed: debt.amount, shown: 110 })
    const newRates = { ...rates, values: { ...values, EUR: 0.9 } }
    expect(debtInView(activity, people, debt, { ...euros, rate: 0.9 }, newRates)).toEqual({ owed: 122.22, shown: 110 })
  })

  it('converts the debt someone opened when it is gone from the activity, and otherwise uses the latest', () => {
    expect(debtInView({ group: trip, expenses: [] }, people, debt, yen)).toEqual({ owed: debt.amount, shown: debt.amount * values.JPY })
    expect(debtInView(activity, people, { ...debt, amount: 50 }, euros)).toEqual({ owed: debt.amount, shown: 110 })
    expect(debtInView(activity, people, { ...debt, amount: 50 }, dollars)).toEqual({ owed: 50, shown: 50 })
  })

  it('is nothing when new rates mean nothing is owed', () => {
    expect(debtInView({ group: trip, expenses: [] }, people, debt, euros, rates)).toEqual({ owed: 0, shown: 0 })
  })
})
