import { applyExchangeRates, expenseOriginal, toMainAmount } from '../../domain/exchange'
import type { ActivityGroup, Expense } from '../../domain/models'
import { MAX_ACTIVITY_AMOUNT } from '../sharing/sharedActivityLimits'
import type { EntryCurrency } from './useEntryCurrency'

export type EntryCheck = {
  /** What the entry comes to in the main currency, or null without a rate. */
  mainAmount: number | null
  /** How many other entries are in the same currency, and change with its rate. */
  affected: number
  /** Why it can't be saved yet. */
  problem: 'no-rate' | 'too-small' | 'too-large' | null
}

/** Converts an amount being entered and finds what would stop it, or the entries its rate changes, from being saved. */
export function checkEntry(entry: Pick<EntryCurrency, 'main' | 'currency' | 'rate' | 'ratesToSave'>, amount: number, group: ActivityGroup, others: Expense[]): EntryCheck {
  if (entry.currency === entry.main) return { mainAmount: amount, affected: 0, problem: null }
  const affected = others.filter(expense => expenseOriginal(group, expense)?.currency === entry.currency).length
  if (entry.rate === null) return { mainAmount: null, affected, problem: 'no-rate' }
  const mainAmount = toMainAmount(amount, entry.rate)
  const rates = entry.ratesToSave('')
  const recalculated = rates ? applyExchangeRates({ group, expenses: others }, rates).expenses : []
  const tooLarge = mainAmount > MAX_ACTIVITY_AMOUNT || recalculated.some(expense => expense.amount > MAX_ACTIVITY_AMOUNT)
  return { mainAmount, affected, problem: tooLarge ? 'too-large' : amount > 0 && mainAmount < 0.01 ? 'too-small' : null }
}
