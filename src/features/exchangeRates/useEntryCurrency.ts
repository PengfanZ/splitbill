import { useState } from 'react'
import { activityCurrency, type CurrencyCode } from '../../domain/currency'
import { mergeRates } from '../../domain/exchange'
import type { ActivityGroup, ExchangeRates } from '../../domain/models'
import type { RatesClient } from './ratesApi'

type RateSet = Pick<ExchangeRates, 'base' | 'values'>

export type EntryCurrency = {
  main: CurrencyCode
  currency: CurrencyCode
  setCurrency: (currency: CurrencyCode) => void
  /** The rate to convert with: 1 in the main currency, null while there is none. */
  rate: number | null
  status: 'idle' | 'loading' | 'failed'
  retry: () => void
  setRate: (rate: number) => void
  fetchTodaysRate: () => void
  /** The activity's rates once this entry is saved, or undefined when they stay as they are. */
  ratesToSave: (setAt: string) => ExchangeRates | undefined
}

const valuesFor = (main: CurrencyCode, rates: RateSet | null | undefined) => rates?.base === main ? rates.values : {}

/**
 * The currency an expense or payment is entered in, and its rate. A rate typed here comes first, then the activity's
 * own, then the latest. Rates are requested only when someone picks a currency that has none, or asks for today's.
 */
export function useEntryCurrency({ group, initial, client }: { group: ActivityGroup; initial: CurrencyCode; client: RatesClient }): EntryCurrency {
  const main = activityCurrency(group)
  const [currency, selectCurrency] = useState(initial)
  const [fetched, setFetched] = useState<ExchangeRates | null>(null)
  const [typed, setTyped] = useState<RateSet | null>(null)
  const [request, setRequest] = useState<EntryCurrency['status']>('idle')
  const activityRates: ExchangeRates['values'] = valuesFor(main, group.rates)
  const available: ExchangeRates['values'] = { ...valuesFor(main, fetched), ...activityRates, ...valuesFor(main, typed) }
  const rate = currency === main ? 1 : available[currency] ?? null

  const load = async (onLoaded?: (rates: ExchangeRates) => boolean) => {
    setRequest('loading')
    try {
      const rates = await client.latest(main)
      setFetched(rates)
      setRequest(onLoaded && !onLoaded(rates) ? 'failed' : 'idle')
    } catch {
      setRequest('failed')
    }
  }
  const setRate = (value: number) => {
    setTyped(current => ({ base: main, values: { ...valuesFor(main, current), [currency]: value } }))
    setRequest('idle')
  }

  return {
    main,
    currency,
    setCurrency: next => {
      selectCurrency(next)
      if (request === 'loading') return
      if (next !== main && available[next] === undefined) void load()
      else setRequest('idle')
    },
    rate,
    status: rate === null && request !== 'loading' ? 'failed' : request,
    retry: () => void load(),
    setRate,
    fetchTodaysRate: () => void load(rates => {
      const today = rates.values[currency]
      if (today === undefined) return false
      setRate(today)
      return true
    }),
    ratesToSave: setAt => currency === main || rate === null || activityRates[currency] === rate
      ? undefined
      : mergeRates(group, { ...valuesFor(main, fetched), ...activityRates, [currency]: rate }, setAt),
  }
}
