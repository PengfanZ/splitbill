import { describe, expect, it } from 'vitest'
import {
  applyExchangeRates,
  changeMainCurrency,
  convertTypedExpense,
  currenciesInUse,
  currencyRate,
  currencyView,
  expenseOriginal,
  formatEntered,
  formatInView,
  lastUsedCurrency,
  mergeRates,
  paidAmountLabel,
  rateDirection,
  rebaseRates,
  roundForCurrency,
  settlementFillAmount,
  settlementMainAmount,
  toMainAmount,
  withOriginal,
} from './exchange'
import { calculateMemberBalance, calculateSettlements, createEqualShares, createSettlementPayment } from './expenses'
import type { ActivityGroup, ExchangeRates, Expense, Member } from './models'

const setAt = '2026-12-20T09:00:00.000Z'
const rates: ExchangeRates = { base: 'USD', setAt, values: { JPY: 161.74, EUR: 0.93472, CNY: 6.7012, KRW: 1337.48 } }
const trip: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya', 'leo', 'ken'], currency: 'USD', rates }
const people: Member[] = trip.memberIds.map(id => ({ id, name: id, initials: id[0], color: '#aaa' }))

function typed(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'ramen', groupId: 'trip', title: 'Ramen dinner', amount: 7600, payerId: 'me', splitMethod: 'equal',
    shares: { me: 1900, maya: 1900, leo: 1900, ken: 1900 }, createdAt: '2026-12-22T00:40:00.000Z', ...overrides,
  }
}

const cents = (amount: number) => Math.round(amount * 100)
const shareCents = (expense: Expense) => Object.values(expense.shares).reduce((sum, share) => sum + cents(share), 0)

describe('converting amounts', () => {
  it('divides by the rate and rounds to cents', () => {
    expect(toMainAmount(4800, 161.74)).toBe(29.68)
    expect(toMainAmount(18.5, 0.93472)).toBe(19.79)
    expect(toMainAmount(1, 1337.48)).toBe(0)
  })

  it('rounds to whole yen and won, and to cents for the rest', () => {
    expect(roundForCurrency(118.34 * 161.74, 'JPY')).toBe(19140)
    expect(roundForCurrency(118.34 * 1337.48, 'KRW')).toBe(158277)
    expect(roundForCurrency(118.34 * 6.7012, 'CNY')).toBe(793.02)
  })
})

describe('entering an expense in another currency', () => {
  it('stores an equal split in the main currency and keeps what was typed', () => {
    const saved = convertTypedExpense(typed(), 'JPY', 161.74)
    expect(saved.amount).toBe(46.99)
    expect(shareCents(saved)).toBe(4699)
    expect(saved.shares).toEqual(createEqualShares(people, 46.99, 'ramen'))
    expect(saved.original).toEqual({ currency: 'JPY', amount: 7600, savedAt: '2026-12-22T00:40:00.000Z' })
  })

  it('stores each typed share of an exact split, leaving out people who pay nothing', () => {
    const saved = convertTypedExpense(typed({ splitMethod: 'exact', shares: { me: 0, maya: 5600, leo: 2000, ken: 0 }, updatedAt: '2026-12-22T01:00:00.000Z' }), 'JPY', 161.74)
    expect(saved.shares).toEqual({ me: 0, maya: 34.62, leo: 12.37, ken: 0 })
    expect(saved.original).toEqual({ currency: 'JPY', amount: 7600, shares: { maya: 5600, leo: 2000 }, savedAt: '2026-12-22T01:00:00.000Z' })
  })

  it('keeps who pays the extra cent when an equal expense is saved again without changes', () => {
    const before = { ...convertTypedExpense(typed(), 'JPY', 161.74), shares: { me: 11.74, maya: 11.75, leo: 11.75, ken: 11.75 } }
    expect(convertTypedExpense(typed(), 'JPY', 161.74, before).shares).toEqual(before.shares)
  })

  it('always adds up to the cent and keeps every exact share within a cent of its value', () => {
    let seed = 20261222
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 2 ** 32
    }
    for (let round = 0; round < 2000; round += 1) {
      const rate = 10 ** (random() * 7 - 3.5)
      const group = Array.from({ length: 1 + Math.floor(random() * 9) }, (_, index) => ({ id: `person-${index}` }))
      const parts = group.map(() => Math.floor(random() * 5_000_000) / 100)
      const amount = Math.round(parts.reduce((sum, part) => sum + part, 0) * 100) / 100
      const id = `expense-${round}`
      const equal = convertTypedExpense(typed({ id, amount, shares: Object.fromEntries(group.map(person => [person.id, 0])) }), 'JPY', rate)
      const exact = convertTypedExpense(typed({ id, amount, splitMethod: 'exact', shares: Object.fromEntries(group.map((person, index) => [person.id, parts[index]])) }), 'JPY', rate)
      expect(shareCents(equal)).toBe(cents(equal.amount))
      expect(shareCents(exact)).toBe(cents(exact.amount))
      group.forEach((person, index) => {
        expect(exact.shares[person.id]).toBeGreaterThanOrEqual(0)
        expect(Math.abs(exact.shares[person.id] * 100 - parts[index] * 100 / rate)).toBeLessThan(1.000001)
      })
    }
  })
})

describe('reading what was typed', () => {
  const saved = convertTypedExpense(typed(), 'JPY', 161.74)

  it('returns it while it is up to date', () => {
    expect(expenseOriginal(trip, saved)).toEqual(saved.original)
    expect(expenseOriginal(trip, typed())).toBeNull()
  })

  it('ignores it after an older version of Tally edited the expense', () => {
    const editedElsewhere = { ...saved, amount: 50, shares: { me: 50 }, updatedAt: '2026-12-23T00:00:00.000Z' }
    expect(expenseOriginal(trip, editedElsewhere)).toBeNull()
    expect(currenciesInUse(trip, [editedElsewhere])).toEqual(['USD'])
  })

  it('ignores it without a matching rate, or when it is in the main currency', () => {
    expect(expenseOriginal({ currency: 'USD' }, saved)).toBeNull()
    expect(expenseOriginal({ currency: 'GBP', rates }, saved)).toBeNull()
    expect(expenseOriginal({ currency: 'USD', rates: { ...rates, values: {} } }, saved)).toBeNull()
    expect(expenseOriginal(trip, { ...saved, original: { ...saved.original!, currency: 'USD' } })).toBeNull()
  })

  it('starts a new expense in the currency of the one added last', () => {
    const dinner = typed({ id: 'dinner', createdAt: '2026-12-22T02:00:00.000Z', paidAt: '2026-12-01T00:00:00.000Z' })
    const payment = { ...saved, id: 'paid', kind: 'settlement' as const, createdAt: '2026-12-23T00:00:00.000Z' }
    expect(lastUsedCurrency(trip, [])).toBe('USD')
    expect(lastUsedCurrency(trip, [saved])).toBe('JPY')
    expect(lastUsedCurrency(trip, [saved, dinner])).toBe('USD')
    expect(lastUsedCurrency(trip, [dinner, { ...saved, createdAt: 'Just now', original: { ...saved.original!, savedAt: 'Just now' } }])).toBe('USD')
    expect(lastUsedCurrency(trip, [payment, saved])).toBe('JPY')
  })

  it('lists the currencies in use, main currency first', () => {
    const euros = convertTypedExpense(typed({ id: 'coffee', amount: 18.5 }), 'EUR', 0.93472)
    expect(currenciesInUse(trip, [saved, euros, saved])).toEqual(['USD', 'EUR', 'JPY'])
    expect(currenciesInUse({}, [])).toEqual(['USD'])
  })
})

describe('rates', () => {
  it('reads a rate only when it is for this main currency', () => {
    expect(currencyRate(trip, 'JPY')).toBe(161.74)
    expect(currencyRate(trip, 'USD')).toBe(1)
    expect(currencyRate(trip, 'THB')).toBeNull()
    expect(currencyRate({ currency: 'EUR', rates }, 'JPY')).toBeNull()
    expect(currencyRate({}, 'JPY')).toBeNull()
  })

  it('adds new rates to the ones already set', () => {
    const later = '2026-12-22T00:00:00.000Z'
    expect(mergeRates({ currency: 'USD', rates: { base: 'USD', setAt, values: { JPY: 160 } } }, { EUR: 0.9, USD: 1 }, later))
      .toEqual({ base: 'USD', setAt: later, values: { JPY: 160, EUR: 0.9 } })
    expect(mergeRates({ currency: 'GBP', rates }, { EUR: 1.2 }, later)).toEqual({ base: 'GBP', setAt: later, values: { EUR: 1.2 } })
    expect(mergeRates({}, { EUR: 0.9 }, later)).toEqual({ base: 'USD', setAt: later, values: { EUR: 0.9 } })
  })

  it('recalculates the rates from each other when the main currency changes', () => {
    const dollars: ExchangeRates = { base: 'USD', setAt, values: { JPY: 160, EUR: 0.8 } }
    expect(rebaseRates(dollars, 'EUR')).toEqual({ base: 'EUR', setAt, values: { USD: 1.25, JPY: 200 } })
    expect(rebaseRates(dollars, 'USD')).toBe(dollars)
    expect(rebaseRates(dollars, 'THB')).toBeUndefined()
  })

  it('reads with the larger number, to 6 significant digits', () => {
    expect(rateDirection('USD', 'JPY', 161.7400001)).toEqual({ from: 'USD', to: 'JPY', inverted: false, value: 161.74 })
    expect(rateDirection('USD', 'EUR', 0.93472)).toEqual({ from: 'EUR', to: 'USD', inverted: true, value: 1.06984 })
    expect(rateDirection('USD', 'EUR', null)).toEqual({ from: 'USD', to: 'EUR', inverted: false, value: null })
  })
})

describe('changing a rate', () => {
  const equal = convertTypedExpense(typed(), 'JPY', 161.74)
  const exact = convertTypedExpense(typed({ id: 'train', amount: 55000, payerId: 'maya', splitMethod: 'exact', shares: { me: 15000, maya: 40000, leo: 0 }, updatedAt: '2026-12-22T01:00:00.000Z' }), 'JPY', 161.74)
  const euros = convertTypedExpense(typed({ id: 'coffee', amount: 18.5 }), 'EUR', 0.93472)
  const dollars = typed({ id: 'stay', amount: 480, shares: { me: 120, maya: 120, leo: 120, ken: 120 } })

  it('recalculates every entry in that currency and nothing else', () => {
    const next = { ...rates, values: { ...rates.values, JPY: 150 } }
    const changed = applyExchangeRates({ group: trip, expenses: [equal, exact, euros, dollars] }, next)
    expect(changed.group.rates).toBe(next)
    expect(changed.expenses[0]).toEqual({ ...equal, amount: 50.67, shares: createEqualShares(people, 50.67, 'ramen') })
    expect(changed.expenses[1]).toEqual({ ...exact, amount: 366.67, shares: { me: 100, maya: 266.67, leo: 0 } })
    expect(changed.expenses[2]).toBe(euros)
    expect(changed.expenses[3]).toBe(dollars)
  })

  it('recalculates payments, and never below one cent', () => {
    const [debt] = calculateSettlements(people, [exact])
    const payment = withOriginal(createSettlementPayment('trip', debt, 61.83, 'pay', '2026-12-22T02:00:00.000Z'), 'JPY', 10000)
    const next = (JPY: number) => applyExchangeRates({ group: trip, expenses: [payment] }, { ...rates, values: { ...rates.values, JPY } }).expenses[0]
    expect(next(150)).toMatchObject({ amount: 66.67, shares: { maya: 66.67 }, original: { currency: 'JPY', amount: 10000 } })
    expect(next(100_000_000)).toMatchObject({ amount: 0.01, shares: { maya: 0.01 } })
  })

  it('leaves a payment that cleared a debt alone when another currency changes', () => {
    const [debt] = calculateSettlements([people[0], people[1]], [exact])
    const filledIn = settlementFillAmount(debt.amount * 161.74, 'JPY')
    const amount = settlementMainAmount(filledIn, filledIn, debt.amount, 161.74)
    const payment = withOriginal(createSettlementPayment('trip', debt, amount, 'pay', '2026-12-22T02:00:00.000Z'), 'JPY', 15000)
    const changed = applyExchangeRates({ group: trip, expenses: [payment, exact] }, { ...rates, values: { ...rates.values, EUR: 0.5 } })
    expect(changed.expenses).toEqual([payment, exact])
    expect(Math.abs(calculateMemberBalance('me', changed.expenses))).toBeLessThan(0.005)
  })

  it('skips an entry whose new rate is missing or whose typed amount is out of date', () => {
    const stale = { ...equal, updatedAt: '2026-12-23T00:00:00.000Z' }
    const next = { base: 'USD' as const, setAt, values: { EUR: 0.5 } }
    expect(applyExchangeRates({ group: trip, expenses: [equal, stale] }, next).expenses).toEqual([equal, stale])
  })
})

describe('paying in another currency', () => {
  it('fills in the whole debt, which clears it exactly', () => {
    expect(settlementFillAmount(118.34 * 161.74, 'JPY')).toBe(19140)
    expect(settlementMainAmount(19140, 19140, 118.34, 161.74)).toBe(118.34)
    // ¥602 is $10.03 on its own, but it was filled in for the whole $10.04.
    expect(toMainAmount(602, 60)).toBe(10.03)
    expect(settlementFillAmount(10.04 * 60, 'JPY')).toBe(602)
    expect(settlementMainAmount(602, 602, 10.04, 60)).toBe(10.04)
  })

  it('converts a smaller payment and never passes the debt', () => {
    expect(settlementMainAmount(10000, 19140, 118.34, 161.74)).toBe(61.83)
    expect(settlementMainAmount(19139.9, 19139, 118.33, 161.74)).toBe(118.33)
  })

  it('fills in at least the smallest amount that currency has', () => {
    expect(settlementFillAmount(0.012, 'JPY')).toBe(1)
    expect(settlementFillAmount(0.00075, 'USD')).toBe(0.01)
  })
})

describe('showing amounts', () => {
  const yen = convertTypedExpense(typed(), 'JPY', 161.74)
  const dollars = typed({ id: 'stay', amount: 480 })

  it('shows the chosen currency only in an activity with several currencies and a rate for it', () => {
    expect(currencyView(trip, [yen], 'JPY')).toEqual({ main: 'USD', currency: 'JPY', rate: 161.74 })
    const main = { main: 'USD', currency: 'USD', rate: 1 }
    expect(currencyView(trip, [yen])).toEqual(main)
    expect(currencyView(trip, [yen], 'THB')).toEqual(main)
    expect(currencyView(trip, [dollars], 'JPY')).toEqual(main)
  })

  it('formats main-currency amounts as before, and whole yen in the rest', () => {
    const inYen = currencyView(trip, [yen], 'JPY')
    expect(formatInView(25058.4, inYen, 'en')).toBe('¥25,058')
    expect(formatInView(-25058.4, inYen, 'zh-CN')).toBe('¥25,058')
    expect(formatInView(1038.217, currencyView(trip, [yen], 'CNY'), 'en')).toBe('¥1,038.22')
    expect(formatInView(23449.5, currencyView({ currency: 'JPY' }, []), 'en')).toBe('¥23,449.50')
  })

  it('drops the decimals of whole yen and won only', () => {
    expect(formatEntered(7600, 'JPY', 'en')).toBe('¥7,600')
    expect(formatEntered(7600.5, 'JPY', 'en')).toBe('¥7,600.50')
    expect(formatEntered(9000, 'KRW', 'zh-CN')).toBe('₩9,000')
    expect(formatEntered(18, 'EUR', 'en')).toBe('€18.00')
  })

  it('shows what was paid in the currency it was paid in', () => {
    const view = currencyView(trip, [yen, dollars])
    expect(paidAmountLabel(trip, yen, view, ['USD', 'JPY'], 'en')).toBe('¥7,600')
    expect(paidAmountLabel(trip, dollars, view, ['USD', 'JPY'], 'en')).toBe('$480.00')
  })

  it('adds the code when a symbol could mean two currencies', () => {
    const yuan = convertTypedExpense(typed({ id: 'tea', amount: 66 }), 'CNY', 6.7012)
    const used = currenciesInUse(trip, [yen, yuan])
    const inDollars = currencyView(trip, [yen, yuan])
    expect(paidAmountLabel(trip, yen, inDollars, used, 'en')).toBe('¥7,600 JPY')
    expect(paidAmountLabel(trip, yuan, inDollars, used, 'en')).toBe('¥66.00 CNY')
    const inYen = currencyView(trip, [yen, yuan], 'JPY')
    expect(paidAmountLabel(trip, yen, inYen, used, 'en')).toBe('¥7,600')
    expect(paidAmountLabel(trip, yuan, inYen, used, 'en')).toBe('¥66.00 CNY')
    const inYuan = currencyView(trip, [yen], 'CNY')
    expect(paidAmountLabel(trip, yen, inYuan, ['USD', 'JPY'], 'en')).toBe('¥7,600 JPY')
  })
})

describe('changing the main currency', () => {
  it('recalculates the stored rates with it', () => {
    expect(changeMainCurrency({ ...trip, rates: { ...rates, values: { JPY: 160, EUR: 0.8 } } }, 'EUR')).toEqual({ ...trip, currency: 'EUR', rates: { base: 'EUR', setAt, values: { USD: 1.25, JPY: 200 } } })
  })

  it('drops rates that cannot be recalculated, and adds none', () => {
    expect(changeMainCurrency(trip, 'GBP')).not.toHaveProperty('rates')
    const plain: ActivityGroup = { id: 'home', name: 'Home', emoji: '⌂', memberIds: ['me'], currency: 'USD' }
    expect(JSON.stringify(changeMainCurrency(plain, 'EUR'))).toBe(JSON.stringify({ ...plain, currency: 'EUR' }))
  })
})
