import { beforeEach, describe, expect, it } from 'vitest'
import { loadViewCurrencies, parseViewCurrencies, saveViewCurrencies, setViewCurrency, VIEW_CURRENCY_KEY } from './viewCurrency'

describe('currencies people chose to see', () => {
  beforeEach(() => localStorage.clear())

  it('reads only known currencies', () => {
    expect(parseViewCurrencies(null)).toEqual({})
    expect(parseViewCurrencies('{')).toEqual({})
    expect(parseViewCurrencies('[]')).toEqual({})
    expect(parseViewCurrencies('null')).toEqual({})
    expect(parseViewCurrencies(JSON.stringify({ 'local:trip': 'JPY', 'live:ABC': 'EUR', 'local:other': 'XYZ', 'local:number': 5, '': 'USD' })))
      .toEqual({ 'local:trip': 'JPY', 'live:ABC': 'EUR' })
  })

  it('saves a choice for one activity and forgets it again', () => {
    const chosen = setViewCurrency({ 'live:ABC': 'EUR' }, 'local:trip', 'JPY')
    saveViewCurrencies(chosen)
    expect(JSON.parse(localStorage.getItem(VIEW_CURRENCY_KEY)!)).toEqual({ 'live:ABC': 'EUR', 'local:trip': 'JPY' })
    expect(loadViewCurrencies()).toEqual(chosen)
    expect(setViewCurrency(chosen, 'local:trip', null)).toEqual({ 'live:ABC': 'EUR' })
    expect(setViewCurrency(chosen, 'local:missing', null)).toBe(chosen)
  })
})
