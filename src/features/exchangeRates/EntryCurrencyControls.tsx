import { useState } from 'react'
import { ArrowLeftRight, CloudOff } from 'lucide-react'
import { Button } from '../../components/Button'
import { SelectMenu, type SelectMenuOption } from '../../components/SelectMenu'
import { currencyLabel, currencyName, currencySymbol, formatMoney, SUPPORTED_CURRENCIES, type CurrencyCode } from '../../domain/currency'
import { rateDirection } from '../../domain/exchange'
import { useLocalization } from '../../i18n/LocalizationContext'
import type { EntryCheck } from './entryCheck'
import { RateField, rateFromText, rateText } from './RateField'
import type { EntryCurrency } from './useEntryCurrency'

/** The currency symbol beside an amount, as a button that changes the currency it is entered in. */
export function EntryCurrencyMenu({ entry, inUse }: { entry: EntryCurrency; inUse: CurrencyCode[] }) {
  const { locale, t } = useLocalization()
  const option = (code: CurrencyCode, group: string): SelectMenuOption<CurrencyCode> => ({
    value: code,
    label: currencyName(code, locale),
    detail: code,
    leading: currencySymbol(code, locale),
    group,
  })
  const symbol = currencySymbol(entry.currency, locale)
  return (
    <SelectMenu
      variant="inline"
      value={entry.currency}
      options={[
        ...inUse.map(code => option(code, t('entryCurrency.inUse'))),
        ...SUPPORTED_CURRENCIES.filter(code => !inUse.includes(code)).map(code => option(code, t('entryCurrency.more'))),
      ]}
      onChange={entry.setCurrency}
      ariaLabel={t('entryCurrency.choose', { currency: currencyLabel(entry.currency, locale) })}
      menuLabel={t('entryCurrency.menu')}
      renderValue={() => <><i>{symbol}</i>{entry.currency === entry.main || symbol === entry.currency ? null : <b>{entry.currency}</b>}</>}
    />
  )
}

/** What an entry in another currency comes to and the rate it uses. Renders nothing in the main currency. */
export function EntryRateLine({ entry, check }: { entry: EntryCurrency; check: EntryCheck }) {
  return entry.currency === entry.main ? null : <RateLine key={entry.currency} entry={entry} check={check} />
}

function RateLine({ entry, check }: { entry: EntryCurrency; check: EntryCheck }) {
  const { locale, t } = useLocalization()
  const [open, setOpen] = useState(false)
  // The editor keeps the direction it opened with, so the rate doesn't flip while someone types.
  const [inverted, setInverted] = useState(false)
  // What is typed in the field, or null while it shows the current rate.
  const [text, setText] = useState<string | null>(null)
  const { main, currency, rate, status } = entry
  const loading = status === 'loading'

  if (!open && rate === null && loading) return <div className="entry-rate entry-rate--loading" role="status">{t('rates.loading')}</div>

  const missing = !open && rate === null
  const shown = rateDirection(main, currency, rate)
  const smallest = formatMoney(0.01, main, locale)
  const message = check.problem === 'too-large' ? t('rates.tooLarge')
    : check.problem === 'too-small' ? t('rates.tooSmall', { amount: smallest })
      : rate === null ? text ? t('rates.invalid') : null
        : status === 'failed' ? t('rates.todayFailed') : null

  const toggle = () => {
    setText(null)
    setInverted(shown.inverted)
    setOpen(!open)
    if (open) entry.discardUnusableRate()
  }
  const type = (value: string) => {
    setText(value)
    setOpen(true)
    entry.setRate(rateFromText(value, inverted))
  }
  const fetchRate = () => {
    setText(null)
    if (missing) entry.retry()
    else entry.fetchTodaysRate()
  }

  return (
    <div className={missing ? 'entry-rate entry-rate--missing' : 'entry-rate'}>
      {missing ? (
        <div className="entry-rate-notice" role="alert"><CloudOff size={18} aria-hidden="true" /><span><b>{t('rates.missingTitle')}</b><small>{t('rates.missingHelp')}</small></span></div>
      ) : (
        <button type="button" className="entry-rate-summary" aria-expanded={open} onClick={toggle}>
          <ArrowLeftRight size={18} aria-hidden="true" />
          <span className="entry-rate-copy">
            <b>{check.mainAmount === null ? t('rates.enter') : `= ${formatMoney(check.mainAmount, main, locale)}`}</b>
            {shown.value === null ? null : <small>{`1 ${shown.from} = ${new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(shown.value)} ${shown.to}`}</small>}
          </span>
          <span className="entry-rate-action">{t(open ? 'rates.done' : 'rates.edit')}</span>
        </button>
      )}
      {open || missing ? (
        <div className="entry-rate-editor">
          <RateField
            label={t('rates.field')}
            from={inverted ? currency : main}
            to={inverted ? main : currency}
            value={text ?? (rate === null ? '' : rateText(rate, inverted))}
            onChange={type}
          />
          {missing ? null : <p>{t('rates.scope', { currency: currencyLabel(currency, locale) })}{check.affected ? ` ${t(check.affected === 1 ? 'rates.affectsOne' : 'rates.affectsMany', { count: check.affected })}` : ''}</p>}
          <Button onClick={fetchRate} disabled={loading}>{t(loading ? 'rates.loading' : missing ? 'rates.retry' : 'rates.useToday')}</Button>
        </div>
      ) : null}
      {message ? <small className="split-error" role="alert">{message}</small> : null}
    </div>
  )
}
