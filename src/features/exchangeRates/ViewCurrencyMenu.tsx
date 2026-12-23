import { SelectMenu } from '../../components/SelectMenu'
import { currencyLabel, SUPPORTED_CURRENCIES, type CurrencyCode } from '../../domain/currency'
import { currencyRate } from '../../domain/exchange'
import type { ActivityGroup } from '../../domain/models'
import { useLocalization } from '../../i18n/LocalizationContext'
import { currencyOptions } from './currencyOptions'

/** Changes the currency this person sees amounts in. Nothing in the activity changes. */
export function ViewCurrencyMenu({ group, inUse, currency, onChange }: {
  group: ActivityGroup
  inUse: CurrencyCode[]
  currency: CurrencyCode
  onChange: (currency: CurrencyCode) => void
}) {
  const { locale, t } = useLocalization()
  const label = currencyLabel(currency, locale)
  const others = SUPPORTED_CURRENCIES.filter(code => !inUse.includes(code) && currencyRate(group, code) !== null)
  return (
    <SelectMenu
      variant="inline"
      align="end"
      className="view-currency"
      value={currency}
      options={[
        ...currencyOptions(inUse, t('entryCurrency.inUse'), locale),
        ...currencyOptions(others, t('entryCurrency.more'), locale),
      ]}
      onChange={onChange}
      ariaLabel={t('viewCurrency.choose', { currency: label })}
      menuLabel={t('viewCurrency.title')}
      title={t('viewCurrency.title')}
      description={t('viewCurrency.help')}
      renderValue={() => <b>{label}</b>}
    />
  )
}
