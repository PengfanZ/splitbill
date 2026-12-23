import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { activityCurrency, currencyName, type CurrencyCode } from '../../domain/currency'
import { applyExchangeRates, currenciesInUse, currencyRate, expenseOriginal, mergeRates, rateDirection } from '../../domain/exchange'
import type { ActivityGroup, ExchangeRates, Expense } from '../../domain/models'
import { useLocalization } from '../../i18n/LocalizationContext'
import { formatLocalizedDay } from '../../i18n/localization'
import { MAX_ACTIVITY_AMOUNT } from '../sharing/sharedActivityLimits'
import { RateField, rateFromText, rateLabel, rateText } from './RateField'
import type { RatesClient } from './ratesApi'

/** What is in a field, and the exact rate it stands for: today's rate has more digits than the field shows. */
type Edit = { text: string; rate: number | null }

/** The activity's rate for each currency in use. Without onSave they are only shown. */
export function ExchangeRatesForm({ group, expenses, client, onSave }: {
  group: ActivityGroup
  expenses: Expense[]
  client: RatesClient
  onSave?: (rates: ExchangeRates) => void
}) {
  const { locale, t, timeZone } = useLocalization()
  const [edits, setEdits] = useState<Partial<Record<CurrencyCode, Edit>>>({})
  const [today, setToday] = useState<ExchangeRates['values']>({})
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed' | 'same'>('idle')
  const main = activityCurrency(group)

  const rows = currenciesInUse(group, expenses).slice(1).map(currency => {
    const current = currencyRate(group, currency)!
    const direction = rateDirection(main, currency, current)
    const edit = edits[currency] ?? { text: rateText(current, direction.inverted), rate: current }
    const count = expenses.filter(expense => expenseOriginal(group, expense)?.currency === currency).length
    return { ...direction, ...edit, currency, current, count }
  })
  const changed = rows.filter(row => row.rate !== row.current)
  const unusable = rows.filter(row => row.rate === null)
  const newRates = (setAt: string) => mergeRates(group, { ...today, ...Object.fromEntries(rows.map(row => [row.currency, row.rate])) }, setAt)
  const tooLarge = !unusable.length && applyExchangeRates({ group, expenses }, newRates('')).expenses.some(expense => expense.amount > MAX_ACTIVITY_AMOUNT)
  const canSave = changed.length > 0 && !unusable.length && !tooLarge
  const recalculated = changed.reduce((count, row) => count + row.count, 0)
  const error = status === 'failed' ? t('rates.todayFailedAll')
    : unusable.some(row => row.text) ? t('rates.invalid')
      : tooLarge ? t('rates.tooLarge') : null
  const note = canSave ? t(recalculated === 1 ? 'rates.recalculatesOne' : 'rates.recalculatesMany', { count: recalculated })
    : status === 'same' ? t('rates.alreadyToday') : null

  const type = (row: typeof rows[number], text: string) => {
    setStatus('idle')
    const rate = text === rateText(row.current, row.inverted) ? row.current : rateFromText(text, row.inverted)
    setEdits(current => ({ ...current, [row.currency]: { text, rate } }))
  }
  const fillTodaysRates = async () => {
    setStatus('loading')
    try {
      const { values } = await client.latest(main)
      const latest = rows.map(row => ({ row, rate: values[row.currency] }))
      if (!latest.every((item): item is { row: typeof rows[number]; rate: number } => item.rate !== undefined)) throw new Error('A rate is missing')
      setToday(values)
      setEdits(Object.fromEntries(latest.map(({ row, rate }) => [row.currency, { text: rateText(rate, row.inverted), rate }])))
      setStatus(latest.every(({ row, rate }) => rate === row.current) ? 'same' : 'idle')
    } catch {
      setStatus('failed')
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave!(newRates(new Date().toISOString()))
  }

  const name = (row: typeof rows[number]) => <span className="activity-rate-name"><b>{currencyName(row.currency, locale)}</b><small>{row.count} {t(row.count === 1 ? 'dashboard.entry' : 'dashboard.entries')}</small></span>
  const heading = <div className="activity-rates-heading"><h3>{t('rates.title')}</h3><p>{t('rates.setOn', { date: formatLocalizedDay(group.rates!.setAt, locale, timeZone) })}</p></div>

  if (!onSave) {
    return <section className="activity-rates">{heading}{rows.map(row => (
      <div className="activity-rate" key={row.currency}>{name(row)}<span className="activity-rate-value">{rateLabel(main, row.currency, row.current, locale)}</span></div>
    ))}</section>
  }
  return (
    <form className="activity-rates-form" onSubmit={submit}>
      <section className="activity-rates">
        {heading}
        {rows.map(row => (
          <div className="activity-rate" key={row.currency}>
            <RateField label={name(row)} from={row.from} to={row.to} value={row.text} onChange={text => type(row, text)} />
          </div>
        ))}
        <div className="activity-rate"><Button onClick={fillTodaysRates} disabled={status === 'loading'}>{t(status === 'loading' ? 'rates.loadingAll' : 'rates.useTodayAll')}</Button></div>
      </section>
      {error ? <small className="split-error" role="alert">{error}</small> : null}
      {note ? <p className="activity-rates-note" role="status">{note}</p> : null}
      <Button type="submit" variant="primary" disabled={!canSave}>{t('rates.save')}</Button>
    </form>
  )
}
