import type { CurrencyCode } from '../../domain/currency'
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

export function RateField({ from, to, label, value, onChange }: {
  from: CurrencyCode
  to: CurrencyCode
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="rate-field">{label}
      <span className="rate-field-row">1 {from} =<input type="number" inputMode="decimal" min="0" step="any" placeholder="0.00" value={value} onChange={event => onChange(event.target.value)} />{to}</span>
    </label>
  )
}
