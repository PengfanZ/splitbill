import type { Expense, Member, Settlement } from './models'
import { formatMoney, type CurrencyCode } from './currency'

export const money = (value: number, currency: CurrencyCode = 'USD', locale = 'en-US') => formatMoney(value, currency, locale)
export const isSettlementPayment = (expense: Expense) => expense.kind === 'settlement'
export const spendingExpenses = (expenses: Expense[]) => expenses.filter(expense => !isSettlementPayment(expense))
export const createExpenseTimestamp = (date = new Date()) => date.toISOString()
/** When the expense was paid: the time someone chose, or else when it was recorded. */
export const expensePaidAt = (expense: Expense) => expense.paidAt ?? expense.createdAt

/** Latest payment first, then latest recorded. Unreadable times compare equal, so a stable sort keeps their order. */
export function compareByPaidAtDesc(a: Expense, b: Expense) {
  const paid = Date.parse(expensePaidAt(b)) - Date.parse(expensePaidAt(a))
  if (paid) return paid
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || 0
}

const expenseDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function formatExpenseTimestamp(expense: Expense, formatter = expenseDateTimeFormatter) {
  const storedTimestamp = expense.updatedAt ?? expense.createdAt
  const date = new Date(storedTimestamp)
  if (Number.isNaN(date.getTime())) return storedTimestamp === 'Just now' ? 'Time not recorded' : storedTimestamp
  return `${expense.updatedAt ? 'Edited' : 'Created'} ${formatter.format(date)}`
}

export function calculateMemberBalance(memberId: string, expenses: Expense[]) {
  return expenses.reduce((balance, expense) => (
    balance
    + (expense.payerId === memberId ? expense.amount : 0)
    - (expense.shares[memberId] ?? 0)
  ), 0)
}

/** A member's net effect from one expense, rounded to cents: positive when they lent, negative when they owe. */
export function memberExpenseNet(memberId: string, expense: Expense) {
  return Math.round(calculateMemberBalance(memberId, [expense]) * 100) / 100
}

export function getSettlementRecipientId(expense: Expense) {
  if (!isSettlementPayment(expense)) return null
  return Object.keys(expense.shares).find(memberId => memberId !== expense.payerId) ?? null
}

export function createSettlementPayment(groupId: string, settlement: Settlement, amount: number, id: string, createdAt = createExpenseTimestamp(), paidAt?: string): Expense {
  const amountCents = Math.round(amount * 100)
  const suggestedCents = Math.round(settlement.amount * 100)
  if (amountCents <= 0 || amountCents > suggestedCents) throw new RangeError('Settlement amount must be within the suggested payment')
  const roundedAmount = amountCents / 100
  return {
    id,
    groupId,
    title: 'Settlement payment',
    amount: roundedAmount,
    payerId: settlement.from.id,
    splitMethod: 'exact',
    shares: { [settlement.to.id]: roundedAmount },
    createdAt,
    ...(paidAt === undefined ? {} : { paidAt }),
    kind: 'settlement',
  }
}

export function calculateSettlements(members: Member[], expenses: Expense[]): Settlement[] {
  const balances = members.map(member => {
    return { member, balance: calculateMemberBalance(member.id, expenses) }
  })
  const creditors = balances
    .filter(item => item.balance > 0.005)
    .map(item => ({ member: item.member, cents: Math.round(item.balance * 100) }))
  const debtors = balances
    .filter(item => item.balance < -0.005)
    .map(item => ({ member: item.member, cents: Math.round(Math.abs(item.balance) * 100) }))
  const settlements: Settlement[] = []
  let creditorIndex = 0
  let debtorIndex = 0

  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex]
    const debtor = debtors[debtorIndex]
    const cents = Math.min(creditor.cents, debtor.cents)
    settlements.push({ from: debtor.member, to: creditor.member, amount: cents / 100 })
    creditor.cents -= cents
    debtor.cents -= cents
    if (creditor.cents === 0) creditorIndex += 1
    if (debtor.cents === 0) debtorIndex += 1
  }

  return settlements
}

/** FNV-1a: a small, stable string hash. Used only to shuffle, never for security. */
function hashText(text: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

/**
 * Orders people for receiving a leftover cent: by a hash of the seed and their ID, then by ID. A different
 * seed gives a different order, and the same seed gives the same order whatever order the people are in.
 */
export function byExtraCentOrder(seed: string) {
  return (a: { id: string }, b: { id: string }) => hashText(`${seed}:${a.id}`) - hashText(`${seed}:${b.id}`) || a.id.localeCompare(b.id)
}

/**
 * Splits an amount equally to the cent. When cents are left over, they go one each to people picked by
 * hashing the expense ID, so a different few pay the extra cent on each expense, and the same expense
 * always picks the same people whatever order its members are in.
 */
export function createEqualShares(members: Array<Pick<Member, 'id'>>, amount: number, expenseId: string) {
  const totalCents = Math.round(amount * 100)
  const base = Math.floor(totalCents / members.length)
  const extra = totalCents - base * members.length
  const payingExtra = new Set([...members].sort(byExtraCentOrder(expenseId)).slice(0, extra).map(member => member.id))

  return Object.fromEntries(members.map(member => [member.id, (base + (payingExtra.has(member.id) ? 1 : 0)) / 100]))
}

/**
 * Equal shares to save for a new or edited expense. An equal expense that keeps its amount and people keeps
 * its stored shares, so editing anything else never moves who pays the extra cents, even for expenses saved
 * before the extra cents were picked per expense.
 */
export function equalSharesForSave(previous: Expense | undefined, members: Array<Pick<Member, 'id'>>, amount: number, expenseId: string) {
  const unchanged = previous?.splitMethod === 'equal'
    && Math.round(previous.amount * 100) === Math.round(amount * 100)
    && members.length === Object.keys(previous.shares).length
    && members.every(member => member.id in previous.shares)
  return unchanged ? { ...previous.shares } : createEqualShares(members, amount, expenseId)
}

/** Whether an equal split between this many people leaves cents that someone has to pay extra. */
export function equalSplitIsUneven(participantCount: number, amount: number) {
  return participantCount > 1 && Math.round(amount * 100) % participantCount !== 0
}

export function createExactShares(members: Member[], values: Record<string, string>) {
  return Object.fromEntries(members.map(member => [member.id, Number(values[member.id]) || 0]))
}
