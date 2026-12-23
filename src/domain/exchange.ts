import { activityCurrency, currencySymbol, formatMoney, SUPPORTED_CURRENCIES, type CurrencyCode } from './currency'
import { byExtraCentOrder, equalSharesForSave, spendingExpenses } from './expenses'
import type { ActivityGroup, ExchangeRates, Expense, OriginalAmount } from './models'

/*
 * An activity counts in one main currency: every expense's `amount` and `shares` are in it. An expense entered in
 * another currency also keeps what was typed, in `original`. A rate is how much of that currency one unit of the
 * main currency buys, so a main amount is the typed amount divided by the rate.
 */

type CurrencyGroup = Pick<ActivityGroup, 'currency' | 'rates'>

/** The currency someone sees amounts in. The main currency has rate 1. */
export type CurrencyView = { main: CurrencyCode; currency: CurrencyCode; rate: number }

const WHOLE_UNIT_CURRENCIES: ReadonlySet<CurrencyCode> = new Set(['JPY', 'KRW'])

export function toMainAmount(amount: number, rate: number) {
  return Math.round(amount * 100 / rate) / 100
}

/** One yen or won, a cent for the rest. */
export function smallestUnit(currency: CurrencyCode) {
  return WHOLE_UNIT_CURRENCIES.has(currency) ? 1 : 0.01
}

/** Whole yen and won, cents for the rest. What one person is owed and another owes round alike. */
export function roundForCurrency(amount: number, currency: CurrencyCode) {
  const size = Math.abs(amount)
  const rounded = WHOLE_UNIT_CURRENCIES.has(currency) ? Math.round(size) : Math.round(size * 100) / 100
  return amount < 0 && rounded ? -rounded : rounded
}

/** Whether an amount is in whole yen or won, which are never divided further. */
export function inSmallestUnits(amount: number, currency: CurrencyCode) {
  return WHOLE_UNIT_CURRENCIES.has(currency) && Number.isInteger(amount)
}

/** The activity's rate for a currency, or null when it has none for its current main currency. */
export function currencyRate(group: CurrencyGroup, currency: CurrencyCode) {
  const main = activityCurrency(group)
  if (currency === main) return 1
  return group.rates?.base === main ? group.rates.values[currency] ?? null : null
}

/**
 * What was typed, if it is up to date. Versions of Tally that don't know about it can change the amount and leave it
 * behind, so it counts only while it is as recent as the expense itself.
 */
export function currentOriginal(expense: Expense): OriginalAmount | null {
  const { original } = expense
  return original && original.savedAt === (expense.updatedAt ?? expense.createdAt) ? original : null
}

/** What was typed for an expense in another currency that the activity has a rate for. */
export function expenseOriginal(group: CurrencyGroup, expense: Expense): OriginalAmount | null {
  const original = currentOriginal(expense)
  if (!original) return null
  if (original.currency === activityCurrency(group) || currencyRate(group, original.currency) === null) return null
  return original
}

/** The main currency, then every other currency something was entered in. */
export function currenciesInUse(group: CurrencyGroup, expenses: Expense[]): CurrencyCode[] {
  const used = new Set(expenses.map(expense => expenseOriginal(group, expense)?.currency))
  return [activityCurrency(group), ...SUPPORTED_CURRENCIES.filter(currency => used.has(currency))]
}

/** The currency of the expense added last, which the next one starts in. */
export function lastUsedCurrency(group: CurrencyGroup, expenses: Expense[]): CurrencyCode {
  const addedAt = (expense: Expense) => Date.parse(expense.createdAt) || 0
  const [first, ...others] = spendingExpenses(expenses)
  if (!first) return activityCurrency(group)
  const last = others.reduce((latest, expense) => addedAt(expense) > addedAt(latest) ? expense : latest, first)
  return expenseOriginal(group, last)?.currency ?? activityCurrency(group)
}

export function withOriginal(expense: Expense, currency: CurrencyCode, amount: number, shares?: Record<string, number>): Expense {
  return {
    ...expense,
    original: { currency, amount, ...(shares ? { shares } : {}), savedAt: expense.updatedAt ?? expense.createdAt },
  }
}

/**
 * Converts typed shares so they add up to the converted total. Cents that rounding adds or loses are corrected for
 * people whose share was rounded the other way, so nobody ends up a full cent from their converted share.
 */
function convertExactShares(shares: Record<string, number>, total: number, rate: number, expenseId: string) {
  const people = Object.entries(shares).map(([id, share]) => {
    const exact = share * 100 / rate
    return { id, exact, cents: Math.round(exact) }
  })
  const difference = Math.round(total * 100) - people.reduce((sum, person) => sum + person.cents, 0)
  const step = Math.sign(difference)
  const corrected = new Set(people
    .filter(person => (person.exact - person.cents) * step > 0)
    .sort(byExtraCentOrder(expenseId))
    .slice(0, Math.abs(difference))
    .map(person => person.id))
  return Object.fromEntries(people.map(person => [person.id, (person.cents + (corrected.has(person.id) ? step : 0)) / 100]))
}

const idsOf = (shares: Record<string, number>) => Object.keys(shares).map(id => ({ id }))

/** Turns an expense whose amounts are in another currency into one stored in the main currency. */
export function convertTypedExpense(typed: Expense, currency: CurrencyCode, rate: number, previous?: Expense): Expense {
  const amount = toMainAmount(typed.amount, rate)
  if (typed.splitMethod === 'equal') {
    return withOriginal({ ...typed, amount, shares: equalSharesForSave(previous, idsOf(typed.shares), amount, typed.id) }, currency, typed.amount)
  }
  const typedShares = Object.fromEntries(Object.entries(typed.shares).filter(([, share]) => share > 0))
  return withOriginal({ ...typed, amount, shares: convertExactShares(typed.shares, amount, rate, typed.id) }, currency, typed.amount, typedShares)
}

/** Adds rates to the ones the activity already has for its main currency. */
export function mergeRates(group: CurrencyGroup, values: ExchangeRates['values'], setAt: string): ExchangeRates {
  const base = activityCurrency(group)
  const merged = { ...(group.rates?.base === base ? group.rates.values : {}), ...values }
  delete merged[base]
  return { base, setAt, values: merged }
}

/** The same rates seen from another main currency, or undefined when it has no rate to go by. */
export function rebaseRates(rates: ExchangeRates, base: CurrencyCode): ExchangeRates | undefined {
  if (base === rates.base) return rates
  const pivot = rates.values[base]
  if (!pivot) return undefined
  const tidy = (value: number) => Number(value.toPrecision(10))
  const values: ExchangeRates['values'] = { [rates.base]: tidy(1 / pivot) }
  for (const [currency, rate] of Object.entries(rates.values) as Array<[CurrencyCode, number]>) {
    if (currency !== base) values[currency] = tidy(rate / pivot)
  }
  return { base, setAt: rates.setAt, values }
}

/** Switches the main currency. Amounts keep their numbers, as before, and the rates are recalculated to match. */
export function changeMainCurrency(group: ActivityGroup, currency: CurrencyCode): ActivityGroup {
  const { rates, ...rest } = group
  const rebased = rates && rebaseRates(rates, currency)
  return { ...rest, currency, ...(rebased ? { rates: rebased } : {}) }
}

/** The typed shares of an exact split. A payment keeps none: the one person paid receives all of it. */
export function originalShares(expense: Expense, original: OriginalAmount): Record<string, number> {
  return Object.fromEntries(Object.keys(expense.shares).map(id => [id, original.shares ? original.shares[id] ?? 0 : original.amount]))
}

function recalculate(expense: Expense, original: OriginalAmount, rate: number): Expense {
  const amount = Math.max(0.01, toMainAmount(original.amount, rate))
  if (expense.splitMethod === 'equal') return { ...expense, amount, shares: equalSharesForSave(expense, idsOf(expense.shares), amount, expense.id) }
  return { ...expense, amount, shares: convertExactShares(originalShares(expense, original), amount, rate, expense.id) }
}

/**
 * Sets the activity's rates and recalculates what was entered in each currency whose rate changed. Nobody edited those
 * expenses, so their edit times stay as they are.
 */
export function applyExchangeRates<T extends { group: ActivityGroup; expenses: Expense[] }>(activity: T, rates: ExchangeRates): T {
  const { group } = activity
  return {
    ...activity,
    group: { ...group, rates },
    expenses: activity.expenses.map(expense => {
      const original = expenseOriginal(group, expense)
      const rate = original ? rates.values[original.currency] : undefined
      return original && rate && rate !== currencyRate(group, original.currency) ? recalculate(expense, original, rate) : expense
    }),
  }
}

/** The whole debt as filled in for a payment: at least the smallest amount its currency has. */
export function settlementFillAmount(debt: number, currency: CurrencyCode) {
  return Math.max(smallestUnit(currency), roundForCurrency(debt, currency))
}

/** What a payment takes off the debt in the main currency. The filled-in amount clears it exactly, although it was rounded. */
export function settlementMainAmount(typed: number, filledIn: number, owed: number, rate: number) {
  return typed === filledIn ? owed : Math.min(toMainAmount(typed, rate), owed)
}

/** The currency to show amounts in: the chosen one, if the activity has several currencies and a rate for it. */
export function currencyView(group: CurrencyGroup, expenses: Expense[], chosen?: CurrencyCode): CurrencyView {
  const main = activityCurrency(group)
  const rate = chosen && currenciesInUse(group, expenses).length > 1 ? currencyRate(group, chosen) : null
  return chosen && rate !== null ? { main, currency: chosen, rate } : { main, currency: main, rate: 1 }
}

/** An amount to put in a field: whole yen and won, cents for the rest. */
export function amountText(amount: number, currency: CurrencyCode) {
  return amount.toFixed(WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2)
}

/** An amount as it was typed: whole yen and won have no decimals. */
export function formatEntered(amount: number, currency: CurrencyCode, locale: string) {
  if (!WHOLE_UNIT_CURRENCIES.has(currency) || !Number.isInteger(amount)) return formatMoney(amount, currency, locale)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

/** An amount already in the currency someone chose to see, without its sign, like formatMoney. */
export function formatInView(amount: number, view: CurrencyView, locale: string) {
  if (view.currency === view.main) return formatMoney(amount, view.main, locale)
  return formatEntered(roundForCurrency(Math.abs(amount), view.currency), view.currency, locale)
}

/** What was paid, in the currency it was paid in, with its code when the symbol alone could mean another currency. */
export function paidAmountLabel(group: CurrencyGroup, expense: Expense, view: CurrencyView, inUse: CurrencyCode[], locale: string) {
  const original = expenseOriginal(group, expense)
  const currency = original?.currency ?? view.main
  const amount = original ? formatEntered(original.amount, currency, locale) : formatMoney(expense.amount, currency, locale)
  const symbol = currencySymbol(currency, locale)
  const ambiguous = currency !== view.currency
    && [view.currency, ...inUse].some(other => other !== currency && currencySymbol(other, locale) === symbol)
  return ambiguous ? `${amount} ${currency}` : amount
}

/** How to read a rate, with the larger number: "1 USD = 161.74 JPY", but "1 EUR = 1.06984 USD". */
export function rateDirection(main: CurrencyCode, currency: CurrencyCode, rate: number | null) {
  const inverted = rate !== null && rate < 1
  return {
    from: inverted ? currency : main,
    to: inverted ? main : currency,
    inverted,
    value: rate === null ? null : Number((inverted ? 1 / rate : rate).toPrecision(6)),
  }
}
