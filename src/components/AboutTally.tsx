import type { TranslationKey } from '../i18n/localization'
import { useLocalization } from '../i18n/LocalizationContext'

type AboutItem = { titleKey: TranslationKey; textKey: TranslationKey }

const FEATURES: readonly AboutItem[] = [
  { titleKey: 'about.splitTitle', textKey: 'about.splitText' },
  { titleKey: 'about.balancesTitle', textKey: 'about.balancesText' },
  { titleKey: 'about.receiptTitle', textKey: 'about.receiptText' },
  { titleKey: 'about.liveTitle', textKey: 'about.liveText' },
  { titleKey: 'about.privateTitle', textKey: 'about.privateText' },
  { titleKey: 'about.offlineTitle', textKey: 'about.offlineText' },
]

const QUESTIONS: readonly AboutItem[] = [
  { titleKey: 'about.freeQuestion', textKey: 'about.freeAnswer' },
  { titleKey: 'about.accountQuestion', textKey: 'about.accountAnswer' },
  { titleKey: 'about.tripQuestion', textKey: 'about.tripAnswer' },
  { titleKey: 'about.centsQuestion', textKey: 'about.centsAnswer' },
  { titleKey: 'about.moneyQuestion', textKey: 'about.moneyAnswer' },
]

/** Says what Tally is on the first screen, which is also the only page search engines can index. */
export function AboutTally() {
  const { t } = useLocalization()
  const items = (list: readonly AboutItem[]) => list.map(item => (
    <div key={item.titleKey} className="about-item"><h3>{t(item.titleKey)}</h3><p>{t(item.textKey)}</p></div>
  ))
  return (
    <div className="about-tally">
      <section aria-labelledby="about-tally-title">
        <h2 id="about-tally-title">{t('about.title')}</h2>
        <p className="about-intro">{t('about.intro')}</p>
        <div className="about-grid">{items(FEATURES)}</div>
      </section>
      <section aria-labelledby="about-questions-title">
        <h2 id="about-questions-title">{t('about.questionsTitle')}</h2>
        <div className="about-grid">{items(QUESTIONS)}</div>
      </section>
    </div>
  )
}
