import { isCurrencyCode, type CurrencyCode } from '../domain/currency'
import { loadBrowserStorageValue, saveBrowserStorageValue } from './browserStorage'

export const VIEW_CURRENCY_KEY = 'tally:view-currency:v1'

/** The currency someone chose to see each activity in, on this device. Activities seen in their main currency aren't listed. */
export type ViewCurrencies = Record<string, CurrencyCode>

export function parseViewCurrencies(stored: string | null): ViewCurrencies {
  try {
    const parsed: unknown = JSON.parse(stored ?? '{}')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, CurrencyCode] =>
      entry[0].length > 0 && isCurrencyCode(entry[1])))
  } catch {
    return {}
  }
}

export function loadViewCurrencies() {
  return loadBrowserStorageValue(VIEW_CURRENCY_KEY, parseViewCurrencies, {})
}

export function saveViewCurrencies(chosen: ViewCurrencies) {
  saveBrowserStorageValue(VIEW_CURRENCY_KEY, chosen)
}

/** Remembers a choice for one activity, or forgets it with null. */
export function setViewCurrency(chosen: ViewCurrencies, scope: string, currency: CurrencyCode | null): ViewCurrencies {
  if (currency) return { ...chosen, [scope]: currency }
  if (!(scope in chosen)) return chosen
  const next = { ...chosen }
  delete next[scope]
  return next
}
