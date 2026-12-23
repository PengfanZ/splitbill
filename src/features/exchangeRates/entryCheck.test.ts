import { describe, expect, it } from 'vitest'
import { convertTypedExpense } from '../../domain/exchange'
import type { ActivityGroup, ExchangeRates, Expense } from '../../domain/models'
import { checkEntry } from './entryCheck'

const createdAt = '2026-12-22T00:00:00.000Z'
const rates: ExchangeRates = { base: 'USD', setAt: createdAt, values: { JPY: 160, EUR: 0.9 } }
const group: ActivityGroup = { id: 'trip', name: 'Trip', emoji: '✈', memberIds: ['me'], currency: 'USD', rates }
const yen = (id: string, amount: number): Expense => convertTypedExpense({
  id, groupId: 'trip', title: id, amount, payerId: 'me', splitMethod: 'equal', shares: { me: amount }, createdAt,
}, 'JPY', 160)
const dollars: Expense = { ...yen('dollars', 1600), original: undefined }
const entry = (rate: number | null, saves?: ExchangeRates['values']) => ({
  main: 'USD' as const, currency: 'JPY' as const, rate,
  ratesToSave: (setAt: string) => saves && { base: 'USD' as const, setAt, values: saves },
})

describe('checkEntry', () => {
  it('converts the amount and counts the other entries in the same currency', () => {
    expect(checkEntry(entry(160), 4800, group, [yen('train', 100), dollars, yen('ramen', 200)])).toEqual({ mainAmount: 30, affected: 2, problem: null })
  })

  it('needs a rate', () => {
    expect(checkEntry(entry(null), 4800, group, [])).toEqual({ mainAmount: null, affected: 0, problem: 'no-rate' })
  })

  it('refuses an amount worth less than a cent, but waits for one to be typed', () => {
    expect(checkEntry(entry(1000), 4, group, []).problem).toBe('too-small')
    expect(checkEntry(entry(1000), 0, group, []).problem).toBeNull()
  })

  it('refuses a rate that makes this amount or another one too large to save', () => {
    expect(checkEntry(entry(0.0000001), 4800, group, []).problem).toBe('too-large')
    expect(checkEntry(entry(0.0001, { JPY: 0.0001 }), 1, group, [yen('villa', 900_000)]).problem).toBe('too-large')
    expect(checkEntry(entry(0.01, { JPY: 0.01 }), 1, group, [yen('villa', 900_000)]).problem).toBeNull()
  })

  it('accepts any amount in the main currency', () => {
    expect(checkEntry({ ...entry(1), currency: 'USD' }, 0.004, group, [dollars])).toEqual({ mainAmount: 0.004, affected: 0, problem: null })
  })
})
