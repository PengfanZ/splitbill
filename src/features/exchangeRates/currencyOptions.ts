import type { SelectMenuOption } from '../../components/SelectMenu'
import { currencyName, currencySymbol, type CurrencyCode } from '../../domain/currency'

/** Menu options for currencies under one heading, by full name with the code below. */
export function currencyOptions(currencies: CurrencyCode[], heading: string, locale: string): Array<SelectMenuOption<CurrencyCode>> {
  return currencies.map(code => ({
    value: code,
    label: currencyName(code, locale),
    detail: code,
    leading: currencySymbol(code, locale),
    group: heading,
  }))
}
