import { ArrowLeftRight, ChevronDown, Equal, LockKeyhole, ReceiptText, UsersRound, WifiOff, type LucideIcon } from 'lucide-react'
import type { TranslationKey } from '../i18n/localization'
import { useLocalization } from '../i18n/LocalizationContext'

const FEATURES: ReadonlyArray<{ icon: LucideIcon; titleKey: TranslationKey; textKey: TranslationKey }> = [
  { icon: Equal, titleKey: 'about.splitTitle', textKey: 'about.splitText' },
  { icon: ArrowLeftRight, titleKey: 'about.balancesTitle', textKey: 'about.balancesText' },
  { icon: ReceiptText, titleKey: 'about.receiptTitle', textKey: 'about.receiptText' },
  { icon: UsersRound, titleKey: 'about.liveTitle', textKey: 'about.liveText' },
  { icon: LockKeyhole, titleKey: 'about.privateTitle', textKey: 'about.privateText' },
  { icon: WifiOff, titleKey: 'about.offlineTitle', textKey: 'about.offlineText' },
]

const QUESTIONS: ReadonlyArray<{ questionKey: TranslationKey; answerKey: TranslationKey }> = [
  { questionKey: 'about.freeQuestion', answerKey: 'about.freeAnswer' },
  { questionKey: 'about.accountQuestion', answerKey: 'about.accountAnswer' },
  { questionKey: 'about.tripQuestion', answerKey: 'about.tripAnswer' },
  { questionKey: 'about.centsQuestion', answerKey: 'about.centsAnswer' },
  { questionKey: 'about.moneyQuestion', answerKey: 'about.moneyAnswer' },
]

/** Pages the build writes from src/searchPages. The addresses are relative, so they work wherever Tally is hosted. */
const GUIDES: ReadonlyArray<{ href: string; titleKey: TranslationKey }> = [
  { href: 'split-trip-expenses/', titleKey: 'about.guideTrip' },
  { href: 'split-restaurant-bill/', titleKey: 'about.guideRestaurant' },
  { href: 'split-bills-with-roommates/', titleKey: 'about.guideRoommates' },
  { href: 'zh/', titleKey: 'about.guideOtherLanguage' },
]

/** Says what Tally is on the first screen, which is also the page search engines index for Tally itself. */
export function AboutTally() {
  const { t } = useLocalization()
  return (
    <div className="about-tally">
      <section aria-labelledby="about-tally-title">
        <h2 id="about-tally-title">{t('about.title')}</h2>
        <p className="about-intro">{t('about.intro')}</p>
        <div className="about-features">
          {FEATURES.map(({ icon: Icon, titleKey, textKey }) => (
            <div key={titleKey} className="about-feature">
              <span className="about-icon"><Icon size={19} /></span>
              <div><h3>{t(titleKey)}</h3><p>{t(textKey)}</p></div>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="about-questions-title">
        <h2 id="about-questions-title">{t('about.questionsTitle')}</h2>
        <div className="about-questions">
          {QUESTIONS.map(({ questionKey, answerKey }) => (
            <details key={questionKey}>
              <summary><h3>{t(questionKey)}</h3><ChevronDown size={18} aria-hidden="true" /></summary>
              <p>{t(answerKey)}</p>
            </details>
          ))}
        </div>
      </section>
      <nav className="about-guides" aria-labelledby="about-guides-title">
        <h2 id="about-guides-title">{t('about.guidesTitle')}</h2>
        <ul>{GUIDES.map(({ href, titleKey }) => <li key={href}><a href={href}>{t(titleKey)}</a></li>)}</ul>
      </nav>
    </div>
  )
}
