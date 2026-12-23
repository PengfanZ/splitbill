import { z } from 'zod'
import { isCurrencyCode, SUPPORTED_CURRENCIES, type CurrencyCode } from '../../domain/currency'
import type { ExchangeRates } from '../../domain/models'
import { EXCHANGE_RATES_ORIGIN } from '../../security/contentSecurityPolicy'
import { MAX_EXCHANGE_RATE } from '../sharing/sharedActivityLimits'

export type RatesClient = {
  /** Today's rate of every other supported currency. */
  latest(base: CurrencyCode): Promise<ExchangeRates>
}

const REQUEST_TIMEOUT_MS = 5_000
const responseSchema = z.array(z.object({ base: z.string(), quote: z.string(), rate: z.number() }))

/** Reads rates from Frankfurter, which needs no key. The request holds currency codes and nothing else. */
export function createRatesClient(request?: typeof fetch, now = () => new Date()): RatesClient {
  return {
    async latest(base) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      try {
        const quotes = SUPPORTED_CURRENCIES.filter(currency => currency !== base).join(',')
        const response = await (request ?? fetch)(`${EXCHANGE_RATES_ORIGIN}/v2/rates?base=${base}&quotes=${quotes}`, {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        })
        if (!response.ok) throw new Error('Exchange rates are unavailable')
        const values: ExchangeRates['values'] = {}
        for (const row of responseSchema.parse(await response.json())) {
          if (row.base === base && row.quote !== base && isCurrencyCode(row.quote) && row.rate > 0 && row.rate <= MAX_EXCHANGE_RATE) values[row.quote] = row.rate
        }
        if (!Object.keys(values).length) throw new Error('Exchange rates are unavailable')
        return { base, setAt: now().toISOString(), values }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

export const exchangeRatesClient = createRatesClient()
