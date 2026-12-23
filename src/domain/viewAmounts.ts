import { applyExchangeRates, currentOriginal, inSmallestUnits, originalShares, roundForCurrency, smallestUnit, type CurrencyView } from './exchange'
import { calculateMemberBalance, calculateSettlements, createEqualShares, getSettlementRecipientId, memberExpenseNet, spendingExpenses } from './expenses'
import type { ActivityGroup, ExchangeRates, Expense, Member, Settlement } from './models'

/*
 * Amounts in the currency someone chose to see. What was typed in that currency counts as it was typed, and only the
 * rest is converted. Converting everything from the main currency would lose a cent on the way there and back: half
 * of €220 is stored as $117.68, which is €109.99.
 */

type Amounts = Pick<Expense, 'amount' | 'shares'>
/** What someone is owed, in cents of the main currency and in the currency being seen. */
type Balance = { cents: number; shown: number }

/** A balance in the currency someone chose to see. */
export type ShownBalance = { amount: number; view: CurrencyView }

const toCents = (amount: number) => Math.round(amount * 100)

/** An expense's amount and shares in the currency being seen. */
export function expenseInView(expense: Expense, view: CurrencyView): Amounts {
  if (view.currency === view.main) return expense
  const original = currentOriginal(expense)
  if (original?.currency !== view.currency) {
    return { amount: expense.amount * view.rate, shares: Object.fromEntries(Object.entries(expense.shares).map(([id, share]) => [id, share * view.rate])) }
  }
  if (expense.splitMethod === 'exact') return { amount: original.amount, shares: originalShares(expense, original) }
  // Leftover cents, or whole yen, go to one person each, so that what people owe adds up to what is owed.
  const unit = inSmallestUnits(original.amount, original.currency) ? 100 : 1
  const shares = createEqualShares(Object.keys(expense.shares).map(id => ({ id })), original.amount / unit, expense.id)
  return { amount: original.amount, shares: Object.fromEntries(Object.entries(shares).map(([id, share]) => [id, toCents(share) * unit / 100])) }
}

/** What one expense means for someone: positive when they lent, negative when they owe. */
export function expenseNetInView(memberId: string, expense: Expense, view: CurrencyView) {
  if (view.currency === view.main) return memberExpenseNet(memberId, expense)
  return roundForCurrency(calculateMemberBalance(memberId, [{ ...expense, ...expenseInView(expense, view) }]), view.currency)
}

/** What was spent, leaving out payments between people. */
export function totalInView(expenses: Expense[], view: CurrencyView) {
  return spendingExpenses(expenses).reduce((total, expense) => total + expenseInView(expense, view).amount, 0)
}

/**
 * Takes a payment off two balances, and returns what it comes to in the currency being seen. When it clears either
 * person's balance it takes all that is left there, so rounding never leaves someone owing a cent they already paid.
 */
function pay(payer: Balance, recipient: Balance, cents: number, converted: number) {
  payer.cents += cents
  recipient.cents -= cents
  const shown = payer.cents === 0 ? -payer.shown : recipient.cents === 0 ? recipient.shown : converted
  payer.shown += shown
  recipient.shown -= shown
  return shown
}

function readBalances(expenses: Expense[], view: CurrencyView) {
  const balances = new Map<string, Balance>()
  const of = (id: string) => {
    const balance = balances.get(id) ?? { cents: 0, shown: 0 }
    balances.set(id, balance)
    return balance
  }
  const addedAt = (expense: Expense) => Date.parse(expense.createdAt) || 0
  // A payment clears what was owed when it was made, so entries are read in the order they were added.
  for (const expense of [...expenses].sort((a, b) => addedAt(a) - addedAt(b))) {
    const { amount, shares } = expenseInView(expense, view)
    const recipientId = getSettlementRecipientId(expense)
    if (recipientId) {
      pay(of(expense.payerId), of(recipientId), toCents(expense.amount), amount)
      continue
    }
    const payer = of(expense.payerId)
    payer.cents += toCents(expense.amount)
    payer.shown += amount
    for (const [id, share] of Object.entries(expense.shares)) {
      const person = of(id)
      person.cents -= toCents(share)
      person.shown -= shares[id]
    }
  }
  return balances
}

/**
 * Everyone's balance in cents of both currencies, rounded so that what people owe adds up to what is owed. When it
 * doesn't after rounding, the cents (or whole yen) go to the people whose own rounding was closest to going that way.
 * Someone settled in the main currency is settled in any.
 */
function roundedBalances(expenses: Expense[], view: CurrencyView) {
  const step = toCents(smallestUnit(view.currency))
  const people = [...readBalances(expenses, view)].map(([id, { cents, shown }]) => {
    const exact = cents === 0 ? 0 : shown * 100 / step
    const units = Math.round(exact)
    return { id, main: cents, units, roundedUpBy: units - exact }
  })
  const extra = people.reduce((sum, person) => sum + person.units, 0)
  const direction = Math.sign(extra)
  const adjustable = people
    .filter(person => person.main !== 0)
    .sort((a, b) => (b.roundedUpBy - a.roundedUpBy) * direction || a.id.localeCompare(b.id))
  for (let left = 0; left < Math.abs(extra); left += 1) adjustable[left % adjustable.length].units -= direction
  return new Map(people.map(({ id, main, units }) => [id, { main, left: units * step }]))
}

/** Everyone's balance: positive when they are owed money. */
export function balancesInView(expenses: Expense[], view: CurrencyView): Map<string, number> {
  if (view.currency === view.main) {
    const ids = new Set(expenses.flatMap(expense => [expense.payerId, ...Object.keys(expense.shares)]))
    return new Map([...ids].map(id => [id, toCents(calculateMemberBalance(id, expenses)) / 100]))
  }
  return new Map([...roundedBalances(expenses, view)].map(([id, { left }]) => [id, left / 100]))
}

/**
 * The suggested payments, worked out from the balances being seen, so that they add up to them. Each also has its
 * amount in the main currency, which clears the same person there.
 */
export function settlementsInView(members: Member[], expenses: Expense[], view: CurrencyView): Array<{ settlement: Settlement; shown: number }> {
  if (view.currency === view.main) return calculateSettlements(members, expenses).map(settlement => ({ settlement, shown: settlement.amount }))
  const balances = roundedBalances(expenses, view)
  const people = members.map(member => ({ member, main: 0, left: 0, ...balances.get(member.id) }))
  const creditors = people.filter(person => person.left > 0)
  const debtors = people.filter(person => person.left < 0)
  const settlements: Array<{ settlement: Settlement; shown: number }> = []
  while (creditors.length && debtors.length) {
    const [creditor] = creditors
    const [debtor] = debtors
    const shown = Math.min(creditor.left, -debtor.left)
    creditor.left -= shown
    debtor.left += shown
    // Someone within a cent of settled can have nothing left to clear in the main currency.
    const main = Math.max(1, debtor.left === 0 ? -debtor.main : creditor.main)
    creditor.main -= main
    debtor.main += main
    settlements.push({ settlement: { from: debtor.member, to: creditor.member, amount: main / 100 }, shown: shown / 100 })
    if (creditor.left === 0) creditors.shift()
    if (debtor.left === 0) debtors.shift()
  }
  return settlements
}

/**
 * What one person owes another, in the main currency and in the one being paid. New rates change every entry in those
 * currencies, and so the debt.
 */
export function debtInView(activity: { group: ActivityGroup; expenses: Expense[] }, members: Member[], opened: Settlement, view: CurrencyView, newRates?: ExchangeRates) {
  if (view.currency === view.main) return { owed: opened.amount, shown: opened.amount }
  const { expenses } = newRates ? applyExchangeRates(activity, newRates) : activity
  const current = settlementsInView(members, expenses, view)
    .find(({ settlement: { from, to } }) => from.id === opened.from.id && to.id === opened.to.id)
  if (current) return { owed: current.settlement.amount, shown: current.shown }
  return newRates ? { owed: 0, shown: 0 } : { owed: opened.amount, shown: opened.amount * view.rate }
}
