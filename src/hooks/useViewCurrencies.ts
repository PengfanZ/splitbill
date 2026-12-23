import { loadViewCurrencies, parseViewCurrencies, saveViewCurrencies, VIEW_CURRENCY_KEY } from '../data/viewCurrency'
import { usePersistentStorageState } from './usePersistentStorageState'

export function useViewCurrencies() {
  return usePersistentStorageState({
    key: VIEW_CURRENCY_KEY,
    load: loadViewCurrencies,
    parse: parseViewCurrencies,
    save: saveViewCurrencies,
  })
}
