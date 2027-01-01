import { deviceStorage } from '../../data/deviceStorage.ts'
import type { AppLocale, TranslationKey } from '../../i18n/localization'

export const CHANGELOG_SEEN_STORAGE_KEY = 'tally:changelog-seen:v1'

export type ChangelogIcon = 'aiText' | 'aiVoice' | 'aiReview' | 'live' | 'share' | 'settle' | 'polish' | 'theme' | 'receipt' | 'csv' | 'agent' | 'currency' | 'swipe' | 'drawer' | 'sheet'

export type ChangelogEntry = {
  id: string
  releasedOn: string
  titleKey: TranslationKey
  summaryKey: TranslationKey
  items: Array<{
    icon: ChangelogIcon
    titleKey: TranslationKey
    descriptionKey: TranslationKey
  }>
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    id: '2026-12-touch-gestures',
    releasedOn: '2026-12-31',
    titleKey: 'changelog.release.touchGesturesTitle',
    summaryKey: 'changelog.release.touchGesturesSummary',
    items: [
      { icon: 'swipe', titleKey: 'changelog.item.swipeTabsTitle', descriptionKey: 'changelog.item.swipeTabsDescription' },
      { icon: 'drawer', titleKey: 'changelog.item.swipeListTitle', descriptionKey: 'changelog.item.swipeListDescription' },
      { icon: 'sheet', titleKey: 'changelog.item.dragSheetTitle', descriptionKey: 'changelog.item.dragSheetDescription' },
    ],
  },
  {
    id: '2026-12-multi-currency',
    releasedOn: '2026-12-22',
    titleKey: 'changelog.release.multiCurrencyTitle',
    summaryKey: 'changelog.release.multiCurrencySummary',
    items: [
      { icon: 'currency', titleKey: 'changelog.item.entryCurrencyTitle', descriptionKey: 'changelog.item.entryCurrencyDescription' },
      { icon: 'polish', titleKey: 'changelog.item.viewCurrencyTitle', descriptionKey: 'changelog.item.viewCurrencyDescription' },
      { icon: 'settle', titleKey: 'changelog.item.settleCurrencyTitle', descriptionKey: 'changelog.item.settleCurrencyDescription' },
    ],
  },
  {
    id: '2026-11-payment-time',
    releasedOn: '2026-11-15',
    titleKey: 'changelog.release.paymentTimeTitle',
    summaryKey: 'changelog.release.paymentTimeSummary',
    items: [
      { icon: 'polish', titleKey: 'changelog.item.paymentTimeTitle', descriptionKey: 'changelog.item.paymentTimeDescription' },
    ],
  },
  {
    id: '2026-10-ai-agents',
    releasedOn: '2026-10-05',
    titleKey: 'changelog.release.aiAgentsTitle',
    summaryKey: 'changelog.release.aiAgentsSummary',
    items: [
      { icon: 'agent', titleKey: 'changelog.item.aiAgentsTitle', descriptionKey: 'changelog.item.aiAgentsDescription' },
    ],
  },
  {
    id: '2026-09-ui-polish',
    releasedOn: '2026-09-25',
    titleKey: 'changelog.release.uiPolishTitle',
    summaryKey: 'changelog.release.uiPolishSummary',
    items: [
      { icon: 'polish', titleKey: 'changelog.item.balanceCardTitle', descriptionKey: 'changelog.item.balanceCardDescription' },
      { icon: 'settle', titleKey: 'changelog.item.dashboardViewsTitle', descriptionKey: 'changelog.item.dashboardViewsDescription' },
      { icon: 'polish', titleKey: 'changelog.item.expenseDaysTitle', descriptionKey: 'changelog.item.expenseDaysDescription' },
      { icon: 'theme', titleKey: 'changelog.item.fasterEntryTitle', descriptionKey: 'changelog.item.fasterEntryDescription' },
    ],
  },
  {
    id: '2026-09-expense-categories',
    releasedOn: '2026-09-22',
    titleKey: 'changelog.release.categoriesTitle',
    summaryKey: 'changelog.release.categoriesSummary',
    items: [
      { icon: 'polish', titleKey: 'changelog.item.categoriesTitle', descriptionKey: 'changelog.item.categoriesDescription' },
      { icon: 'polish', titleKey: 'changelog.item.categorySummaryTitle', descriptionKey: 'changelog.item.categorySummaryDescription' },
      { icon: 'polish', titleKey: 'changelog.item.expenseRowsTitle', descriptionKey: 'changelog.item.expenseRowsDescription' },
    ],
  },
  {
    id: '2026-09-friend-removal',
    releasedOn: '2026-09-09',
    titleKey: 'changelog.release.friendsTitle',
    summaryKey: 'changelog.release.friendsSummary',
    items: [
      {
        icon: 'polish',
        titleKey: 'changelog.item.removeFriendTitle',
        descriptionKey: 'changelog.item.removeFriendDescription',
      },
      {
        icon: 'live',
        titleKey: 'changelog.item.restoreFriendTitle',
        descriptionKey: 'changelog.item.restoreFriendDescription',
      },
    ],
  },
  {
    id: '2026-08-csv-export',
    releasedOn: '2026-08-29',
    titleKey: 'changelog.release.csvTitle',
    summaryKey: 'changelog.release.csvSummary',
    items: [
      {
        icon: 'csv',
        titleKey: 'changelog.item.csvScopeTitle',
        descriptionKey: 'changelog.item.csvScopeDescription',
      },
      {
        icon: 'csv',
        titleKey: 'changelog.item.csvDetailsTitle',
        descriptionKey: 'changelog.item.csvDetailsDescription',
      },
    ],
  },
  {
    id: '2026-08-receipt-splitting',
    releasedOn: '2026-08-23',
    titleKey: 'changelog.release.receiptTitle',
    summaryKey: 'changelog.release.receiptSummary',
    items: [
      {
        icon: 'receipt',
        titleKey: 'changelog.item.receiptScanTitle',
        descriptionKey: 'changelog.item.receiptScanDescription',
      },
      {
        icon: 'aiReview',
        titleKey: 'changelog.item.receiptAssignTitle',
        descriptionKey: 'changelog.item.receiptAssignDescription',
      },
    ],
  },
  {
    id: '2026-08-appearance',
    releasedOn: '2026-08-20',
    titleKey: 'changelog.release.themeTitle',
    summaryKey: 'changelog.release.themeSummary',
    items: [
      {
        icon: 'theme',
        titleKey: 'changelog.item.themeTitle',
        descriptionKey: 'changelog.item.themeDescription',
      },
    ],
  },
  {
    id: '2026-08-live-controls',
    releasedOn: '2026-08-08',
    titleKey: 'changelog.release.liveControlsTitle',
    summaryKey: 'changelog.release.liveControlsSummary',
    items: [
      {
        icon: 'live',
        titleKey: 'changelog.item.endLiveTitle',
        descriptionKey: 'changelog.item.endLiveDescription',
      },
      {
        icon: 'polish',
        titleKey: 'changelog.item.saferSharingTitle',
        descriptionKey: 'changelog.item.saferSharingDescription',
      },
    ],
  },
  {
    id: '2026-08-ai-entry',
    releasedOn: '2026-08-02',
    titleKey: 'changelog.release.aiTitle',
    summaryKey: 'changelog.release.aiSummary',
    items: [
      {
        icon: 'aiText',
        titleKey: 'changelog.item.aiTextTitle',
        descriptionKey: 'changelog.item.aiTextDescription',
      },
      {
        icon: 'aiVoice',
        titleKey: 'changelog.item.aiVoiceTitle',
        descriptionKey: 'changelog.item.aiVoiceDescription',
      },
      {
        icon: 'aiReview',
        titleKey: 'changelog.item.aiReviewTitle',
        descriptionKey: 'changelog.item.aiReviewDescription',
      },
    ],
  },
  {
    id: '2026-07-live-sharing',
    releasedOn: '2026-07-26',
    titleKey: 'changelog.release.liveTitle',
    summaryKey: 'changelog.release.liveSummary',
    items: [
      {
        icon: 'live',
        titleKey: 'changelog.item.liveTitle',
        descriptionKey: 'changelog.item.liveDescription',
      },
      {
        icon: 'share',
        titleKey: 'changelog.item.shareTitle',
        descriptionKey: 'changelog.item.shareDescription',
      },
      {
        icon: 'settle',
        titleKey: 'changelog.item.settleTitle',
        descriptionKey: 'changelog.item.settleDescription',
      },
      {
        icon: 'polish',
        titleKey: 'changelog.item.polishTitle',
        descriptionKey: 'changelog.item.polishDescription',
      },
    ],
  },
]

export const LATEST_CHANGELOG_ID = CHANGELOG_ENTRIES[0].id

export function hasSeenLatestChangelog(storage: Pick<Storage, 'getItem'> = deviceStorage()) {
  try {
    return storage.getItem(CHANGELOG_SEEN_STORAGE_KEY) === LATEST_CHANGELOG_ID
  } catch {
    return false
  }
}

export function markLatestChangelogSeen(storage: Pick<Storage, 'setItem'> = deviceStorage()) {
  try {
    storage.setItem(CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID)
  } catch {
    // Changelog access should never prevent the app from working.
  }
}

export function formatChangelogDate(value: string, locale: AppLocale) {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`))
}
