import type { ReactNode } from 'react'
import type { CurrencyCode } from '../../domain/currency'
import { rateDirection } from '../../domain/exchange'
import { MAX_EXCHANGE_RATE } from '../sharing/sharedActivityLimits'

/** A rate as written in its field: how much one unit buys, in either direction, to 6 significant digits. */
export function rateText(rate: number, inverted: boolean) {
  return String(Number((inverted ? 1 / rate : rate).toPrecision(6)))
}

/** The rate typed in a field, or null when it can't be used. */
export function rateFromText(text: string, inverted: boolean) {
  const typed = Number(text)
  const rate = inverted ? 1 / typed : typed
  return typed > 0 && rate <= MAX_EXCHANGE_RATE ? rate : null
}

/** A rate to read, such as "1 USD = 161.74 JPY". */
export function rateLabel(main: CurrencyCode, currency: CurrencyCode, rate: number, locale: string) {
  const { from, to, inverted } = rateDirection(main, currency, rate)
  return `1 ${from} = ${new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(inverted ? 1 / rate : rate)} ${to}`
}

export function RateField({ from, to, label, value, onChange }: {
  from: CurrencyCode
  to: CurrencyCode
  label: ReactNode
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="rate-field">{label}
      <span className="rate-field-row">1 {from} =<input type="number" inputMode="decimal" min="0" step="any" placeholder="0.00" value={value} onChange={event => onChange(event.target.value)} />{to}</span>
    </label>
  )
}
