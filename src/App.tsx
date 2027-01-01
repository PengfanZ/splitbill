import { QueryClientProvider } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { AnalyticsClient, AnalyticsEvent, AnalyticsSurface } from './analytics'
import { FreshStart, Sidebar, Topbar } from './components/AppShell'
import { ConfirmDialog } from './components/ConfirmDialog'
import { removeActivityIdentity, selectActivityIdentity } from './data/activityIdentity'
import { createIdentity } from './data/identity'
import { setViewCurrency } from './data/viewCurrency'
import { EMPTY_STATE } from './data/storage'
import { activityCurrency, currencyLabel, type CurrencyCode } from './domain/currency'
import type { CategoryChange } from './domain/categories'
import { categoryMutationEvent, persistCategoryChange } from './features/categories/categoryChanges'
import { calculateMemberBalance, isSettlementPayment, spendingExpenses } from './domain/expenses'
import { CURRENT_USER } from './domain/members'
import { activeActivityMembers, isInactiveMember, removeActivityFriend, restoreActivityFriend } from './domain/memberRemoval'
import { applyExchangeRates, changeMainCurrency, currenciesInUse, currencyView, paidAmountLabel } from './domain/exchange'
import type { ActivityGroup, ExchangeRates, Expense, Settlement } from './domain/models'
import { balancesInView, type ShownBalance } from './domain/viewAmounts'
import type { AiExpenseClient } from './features/aiExpense/aiExpenseApi'
import { withAiExpenseAnalytics } from './features/aiExpense/aiExpenseAnalytics'
import { GroupDashboard } from './features/activity/ActivityDashboard'
import { RemoveFriendModal } from './features/activity/RemoveFriendModal'
import { AddFriendModal, CreateGroupModal, ExpenseModal, SettleUpModal, type CategorySuggestionOutcome, type ExpenseInputTab } from './features/activity/ActivityModals'
import {
  hasSeenLatestChangelog,
  LATEST_CHANGELOG_ID,
  markLatestChangelogSeen,
} from './features/changelog/changelog'
import type { FeedbackClient, FeedbackRating } from './features/feedback/feedbackApi'
import type { RatingPromptTrigger } from './features/feedback/RatingPrompt'
import { useAiFeedbackPrompt } from './features/feedback/useAiFeedbackPrompt'
import type { ReceiptClient } from './features/receiptSplit/receiptApi'
import { trackReceiptConfirmed, withReceiptAnalytics } from './features/receiptSplit/receiptAnalytics'
import {
  markCsvExportRatingPromptHandled,
  markRatingPromptHandled,
  shouldShowCsvExportRatingPrompt,
  shouldShowRatingPrompt,
} from './features/feedback/ratingPromptStorage'
import {
  addLocalExpense,
  addLocalExpenses,
  addLocalFriends,
  applyLocalExchangeRates,
  createActivityFriends,
  createLocalActivity,
  deleteLocalActivity,
  deleteLocalExpense,
  removeLocalFriend,
  updateLocalActivityCurrency,
  updateLocalExpense,
} from './features/activity/activityState'
import type { RatesClient } from './features/exchangeRates/ratesApi'
import { IdentityModal } from './features/identity/IdentityModal'
import type { LiveActivityClient } from './features/liveSharing/liveActivityConfig'
import { LiveActivityStatusBanner } from './features/liveSharing/LiveActivityStatusBanner'
import { useLiveActivitySession } from './features/liveSharing/useLiveActivitySession'
import { AgentLinkGate } from './features/mcp/AgentLinkApproval'
import type { AgentGuideTarget } from './features/mcp/AgentGuideModal'
import { isAgentGuideHash } from './features/mcp/agentGuideState'
import { BrowserToPwaHandoff, JoinActivityModal } from './features/sharing/JoinActivityModal'
import { canOfferLive } from './features/liveSharing/iosLive'
import { isStandalonePwa } from './pwa/displayMode'
import { useInstallGuide } from './pwa/installGuide'
import { isInstallPromptPending, markInstallPromptDone, markInstallPromptPending } from './pwa/installPromptState'
import { InstallPromptCard, type InstallPromptOutcome } from './features/install/InstallPromptCard'
import { LiveActivityIdentityModal, type LiveActivityIdentityMode } from './features/sharing/LiveActivityIdentityModal'
import {
  getSharedActivitySender,
  saveSharedActivityCopy,
} from './features/sharing/sharedActivity'
import { useActivitySharing, type ActivityFeedback } from './features/sharing/useActivitySharing'
import { usePersistedState } from './hooks/usePersistedState'
import { useIdentity } from './hooks/useIdentity'
import { useAppAnalytics } from './hooks/useAppAnalytics'
import { useActivityIdentitySelections } from './hooks/useActivityIdentitySelections'
import { useViewCurrencies } from './hooks/useViewCurrencies'
import { LocalizationProvider, useLocalization } from './i18n/LocalizationContext'
import { formatLocalizedList } from './i18n/localization'
import { createAppQueryClient } from './queryClient'
import { ThemeProvider } from './theme/ThemeContext'

type ModalType = 'group' | 'friend' | 'expense' | 'settlement' | 'identity' | 'join' | 'live-identity' | 'feedback' | 'csv-export' | null
type AppProps = {
  aiExpenseClient?: Pick<AiExpenseClient, 'parseBatch'> | null
  analyticsClient?: AnalyticsClient | null
  feedbackClient?: Pick<FeedbackClient, 'submit'> | null
  liveActivityClient?: LiveActivityClient | null
  ratesClient?: RatesClient
  receiptClient?: Pick<ReceiptClient, 'parse'> | null
}
type ConfirmationRequest = {
  confirmLabel: string
  description: string
  onConfirm: () => boolean | void | Promise<boolean | void>
  title: string
}
function markRatingPromptTriggerHandled(trigger: Exclude<RatingPromptTrigger, 'ai'> | null) {
  if (trigger === 'csv-export') {
    markCsvExportRatingPromptHandled()
    return
  }
  markRatingPromptHandled(LATEST_CHANGELOG_ID)
}

const LiveActivityQrModal = lazy(() => import('./features/sharing/LiveActivityQrModal').then(module => ({ default: module.LiveActivityQrModal })))
const ChangelogModal = lazy(() => import('./features/changelog/ChangelogModal').then(module => ({ default: module.ChangelogModal })))
const FeedbackModal = lazy(() => import('./features/feedback/FeedbackModal').then(module => ({ default: module.FeedbackModal })))
const AgentGuideModal = lazy(() => import('./features/mcp/AgentGuideModal').then(module => ({ default: module.AgentGuideModal })))
const RatingPrompt = lazy(() => import('./features/feedback/RatingPrompt').then(module => ({ default: module.RatingPrompt })))
const CsvExportModal = lazy(() => import('./features/dataExport/CsvExportModal').then(module => ({ default: module.CsvExportModal })))

/** Part of a save's key: the same main-currency amount can come from another currency or rate. */
const currencyKey = (expense: Expense, rates?: ExchangeRates) => [
  ...(expense.original ? [expense.original.currency, expense.original.amount] : []),
  ...(rates ? [rates.values] : []),
]

const FOREIGN_ENTRY_EVENTS = {
  expense_added: 'foreign_expense_added',
  settlement_recorded: 'foreign_settlement_recorded',
} as const

const EXPENSE_INPUT_TAB_EVENTS: Record<ExpenseInputTab, AnalyticsEvent> = {
  manual: 'expense_input_manual_selected',
  'ai-text': 'expense_input_ai_text_selected',
  'ai-voice': 'expense_input_ai_voice_selected',
  receipt: 'expense_input_receipt_selected',
}

function LocalizedApp({ aiExpenseClient = null, analyticsClient = null, feedbackClient = null, liveActivityClient, ratesClient, receiptClient = null }: AppProps = {}) {
  const [state, setState] = usePersistedState()
  const [identity, setIdentity] = useIdentity()
  const [activityIdentities, setActivityIdentities] = useActivityIdentitySelections()
  const [viewCurrencies, setViewCurrencies] = useViewCurrencies()
  const [changelogState, setChangelogState] = useState(() => {
    const seen = hasSeenLatestChangelog()
    // Arriving through the #agents link opens the agent guide instead; the unread dot still points to What's new.
    return { open: Boolean(identity) && !seen && !isAgentGuideHash(window.location.hash), unread: !seen }
  })
  const { locale, t } = useLocalization()
  const [query, setQuery] = useState('')
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [modal, setModal] = useState<ModalType>(null)
  const [agentGuide, setAgentGuide] = useState<AgentGuideTarget | null>(() => isAgentGuideHash(window.location.hash) ? { kind: 'general' } : null)

  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
  const [settlingDirection, setSettlingDirection] = useState<Settlement | null>(null)
  const [activityFeedback, setActivityFeedback] = useState<ActivityFeedback>(null)
  const [liveIdentityMode, setLiveIdentityMode] = useState<LiveActivityIdentityMode | null>(null)
  const [confirmation, setConfirmation] = useState<ConfirmationRequest | null>(null)
  const [confirmationBusy, setConfirmationBusy] = useState(false)
  const [friendRemoval, setFriendRemoval] = useState<{ scope: string; memberId: string } | null>(null)
  const [friendRemovalError, setFriendRemovalError] = useState<string | null>(null)
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null)
  const [feedbackInitialRating, setFeedbackInitialRating] = useState<FeedbackRating | null>(null)
  const [manualRatingPromptTrigger, setRatingPromptTrigger] = useState<Exclude<RatingPromptTrigger, 'ai'> | null>(null)
  const selectedGroupIdAtLoad = state.selectedGroupId ?? state.groups[0]?.id ?? null
  const live = useLiveActivitySession({
    initialSelectedGroupId: selectedGroupIdAtLoad,
    liveActivityClient,
    setPersistedState: setState,
    t,
  })
  const analyticsSurface: AnalyticsSurface = live.credentials ? 'live' : 'local'
  const installGuide = useInstallGuide()
  const [installPromptPending, setInstallPromptPending] = useState(() => isInstallPromptPending())
  const trackInstallPromptShown = useCallback(
    () => analyticsClient?.track('install_prompt_shown', analyticsSurface, locale),
    [analyticsClient, analyticsSurface, locale],
  )
  const closeInstallPrompt = (outcome: InstallPromptOutcome) => {
    markInstallPromptDone()
    setInstallPromptPending(false)
    analyticsClient?.track(outcome === 'accepted' ? 'install_prompt_accepted' : 'install_prompt_dismissed', analyticsSurface, locale)
  }
  const trackAgentEvent = (event: AnalyticsEvent) => analyticsClient?.track(event, analyticsSurface, locale)

  useEffect(() => {
    // The #agents link opens the general guide; the fragment is dropped so a reload doesn't reopen it.
    // Registered after the Live session's listener, which must still see #agents to keep the open activity.
    const openFromLink = () => {
      if (!isAgentGuideHash(window.location.hash)) return
      analyticsClient?.track('agent_guide_opened_link', analyticsSurface, locale)
      setAgentGuide({ kind: 'general' })
      const url = new URL(window.location.href)
      url.hash = ''
      window.history.replaceState(null, '', url)
    }
    openFromLink()
    window.addEventListener('hashchange', openFromLink)
    return () => window.removeEventListener('hashchange', openFromLink)
  }, [analyticsClient, analyticsSurface, locale])

  const selectedGroup = useMemo(
    () => state.groups.find(group => group.id === state.selectedGroupId) ?? state.groups[0] ?? null,
    [state.groups, state.selectedGroupId],
  )
  const currentUser = useMemo(
    () => identity ?? { ...CURRENT_USER, name: t('common.you') },
    [identity, t],
  )
  const selectedMembers = useMemo(
    () => selectedGroup
      ? [currentUser, ...state.friends.filter(friend => selectedGroup.memberIds.includes(friend.id))]
      : [currentUser],
    [currentUser, selectedGroup, state.friends],
  )
  const selectedExpenses = useMemo(
    () => selectedGroup
      ? state.expenses.filter(expense => expense.groupId === selectedGroup.id)
      : [],
    [selectedGroup, state.expenses],
  )
  const liveActivity = live.activity
  const liveSession = live.session
  const connectedLiveSession = live.connectionState === 'connected' ? liveSession : null
  const liveMembers = live.members
  const activeGroup = liveActivity?.group ?? selectedGroup
  const activeMembers = liveActivity ? liveMembers : selectedMembers
  const activeExpenses = liveActivity?.expenses ?? selectedExpenses
  const activeIdentityScope = activeGroup
    ? live.credentials ? `live:${live.credentials.code}` : `local:${activeGroup.id}`
    : null
  const activeMemberId = useMemo(() => {
    if (!activeIdentityScope) return null
    const savedMemberId = activityIdentities[activeIdentityScope]
    if (savedMemberId && activeMembers.some(member => member.id === savedMemberId)) return savedMemberId
    if (!liveActivity) return 'me'
    const identityName = identity?.name.trim().toLocaleLowerCase()
    if (!identityName) return null
    const matchingMembers = activeMembers.filter(member => member.name.trim().toLocaleLowerCase() === identityName)
    return matchingMembers.length === 1 ? matchingMembers[0].id : null
  }, [activeIdentityScope, activeMembers, activityIdentities, identity?.name, liveActivity])
  const activeMember = activeMembers.find(member => member.id === activeMemberId) ?? null
  const removingFriend = friendRemoval?.scope === activeIdentityScope
    ? activeMembers.find(member => member.id === friendRemoval?.memberId && !isInactiveMember(activeGroup!, member.id))
    : undefined
  const liveEditBlocked = Boolean(live.credentials && !live.editable)
  const displayedGroup = liveActivity?.group ?? selectedGroup
  const displayedMemberCount = liveActivity
    ? activeActivityMembers(liveActivity.group, liveMembers).length
    : selectedGroup
      ? activeActivityMembers(selectedGroup, selectedMembers).length
      : 0
  const displayedLiveNotice = live.displayedNotice
  const liveEnd = live.end
  const liveActivityCodes = live.activityCodes
  const { activityBalances, shownBalances } = useMemo(() => {
    const activityBalances: Record<string, number> = {}
    const shownBalances: Record<string, ShownBalance> = {}
    for (const group of state.groups) {
      const expenses = state.expenses.filter(expense => expense.groupId === group.id)
      if (!expenses.length) continue
      const savedMemberId = activityIdentities[`local:${group.id}`]
      const memberId = savedMemberId && group.memberIds.includes(savedMemberId) ? savedMemberId : 'me'
      activityBalances[group.id] = Math.round(calculateMemberBalance(memberId, expenses) * 100) / 100
      const chosen = viewCurrencies[`local:${group.id}`]
      if (!chosen) continue
      const view = currencyView(group, expenses, chosen)
      shownBalances[group.id] = { amount: balancesInView(expenses, view).get(memberId) ?? 0, view }
    }
    return { activityBalances, shownBalances }
  }, [activityIdentities, state.expenses, state.groups, viewCurrencies])
  const bookmarkedLiveGroupId = live.bookmarkedGroupId
  const trackedAiExpenseClient = useMemo(
    () => withAiExpenseAnalytics(aiExpenseClient, analyticsClient, analyticsSurface, locale),
    [aiExpenseClient, analyticsClient, analyticsSurface, locale],
  )
  const trackedReceiptClient = useMemo(
    () => withReceiptAnalytics(receiptClient, analyticsClient, analyticsSurface, locale),
    [analyticsClient, analyticsSurface, locale, receiptClient],
  )
  const aiFeedback = useAiFeedbackPrompt({
    aiExpenseClient: trackedAiExpenseClient,
    receiptClient: trackedReceiptClient,
    enabled: Boolean(feedbackClient),
  })
  const handleSuccessfulShare = () => {
    if (feedbackClient && shouldShowRatingPrompt(LATEST_CHANGELOG_ID)) setRatingPromptTrigger('share')
  }
  const handleCsvDownloaded = () => {
    analyticsClient?.track('csv_export_completed', analyticsSurface, locale)
    if (feedbackClient && shouldShowCsvExportRatingPrompt()) setRatingPromptTrigger('csv-export')
  }
  const sharing = useActivitySharing({
    analyticsClient,
    createLiveActivity: live.create,
    locale,
    notifyLive: live.notify,
    onShareCompleted: handleSuccessfulShare,
    setActivityFeedback,
    t,
  })
  const qrShare = sharing.qrShare
  const feedbackBlocked = Boolean(modal || qrShare || changelogState.open || agentGuide || confirmation || removingFriend || !identity)
  const ratingPromptTrigger = manualRatingPromptTrigger ?? (aiFeedback.pending && !feedbackBlocked ? 'ai' : null)
  const markCurrentRatingPromptHandled = () => {
    if (aiFeedback.pending) aiFeedback.dismiss()
    if (ratingPromptTrigger !== 'ai') markRatingPromptTriggerHandled(ratingPromptTrigger)
  }

  const changeActiveMember = activeIdentityScope
    ? (memberId: string) => setActivityIdentities(current => selectActivityIdentity(current, activeIdentityScope, memberId))
    : undefined

  const viewCurrency = activeIdentityScope ? viewCurrencies[activeIdentityScope] : undefined
  const changeViewCurrency = activeGroup && activeIdentityScope
    ? (currency: CurrencyCode) => {
      setViewCurrencies(current =>
        setViewCurrency(current, activeIdentityScope, currency === activityCurrency(activeGroup) ? null : currency))
      // The menu also reports picking the currency already shown.
      const shown = currencyView(activeGroup, activeExpenses, viewCurrency).currency
      if (currency !== shown) analyticsClient?.track('view_currency_selected', analyticsSurface, locale)
    }
    : undefined

  useAppAnalytics(analyticsClient, analyticsSurface, locale, liveSession?.record.code ?? null)

  useEffect(() => {
    if (!feedbackNotice) return
    const timer = window.setTimeout(() => setFeedbackNotice(null), 4_000)
    return () => window.clearTimeout(timer)
  }, [feedbackNotice])

  const openChangelog = () => {
    markLatestChangelogSeen()
    setChangelogState({ open: true, unread: false })
  }

  const closeChangelog = () => {
    markLatestChangelogSeen()
    setChangelogState({ open: false, unread: false })
  }

  const openFeedback = () => {
    if (aiFeedback.pending) aiFeedback.dismiss()
    setFeedbackInitialRating(null)
    setModal('feedback')
  }

  const openFeedbackFromRatingPrompt = (rating: FeedbackRating | null) => {
    markCurrentRatingPromptHandled()
    setRatingPromptTrigger(null)
    setFeedbackInitialRating(rating)
    setModal('feedback')
  }

  const closeFeedback = () => {
    setFeedbackInitialRating(null)
    setModal(null)
  }

  const closeRatingPrompt = () => {
    markCurrentRatingPromptHandled()
    setRatingPromptTrigger(null)
  }

  const finishFeedback = () => {
    analyticsClient?.track('feedback_submitted', analyticsSurface, locale)
    markCurrentRatingPromptHandled()
    setRatingPromptTrigger(null)
    setFeedbackInitialRating(null)
    setModal(null)
    setFeedbackNotice(t('feedbackForm.success'))
  }

  const closeLiveActivity = () => {
    live.close()
    setModal(null)
    setLiveIdentityMode(null)
  }

  const joinSharedActivity = (hash: string) => {
    setModal(null)
    if (window.location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'))
    else window.location.hash = hash
  }

  const openActivity = (groupId: string) => {
    if (live.openBookmarked(groupId)) {
      setModal(null)
      return
    }
    if (live.credentials) closeLiveActivity()
    setState(current => ({ ...current, selectedGroupId: groupId }))
  }

  const saveLiveActivityCopy = (
    activityToCopy: NonNullable<typeof liveActivity>,
    identityMode: NonNullable<typeof liveIdentityMode>,
    viewerId: string,
  ) => {
    const sourceGroupId = live.mirroredGroupId
    const replacingExpiredLiveActivity = identityMode === 'live-recovery' && sourceGroupId
    const activity = identityMode === 'live-copy'
      ? { ...activityToCopy, group: { ...activityToCopy.group, name: t('live.copyName', { name: activityToCopy.group.name }) } }
      : activityToCopy
    setState(current => {
      const baseState = replacingExpiredLiveActivity
        ? deleteLocalActivity(current, sourceGroupId)
        : current
      return saveSharedActivityCopy(baseState, activity, viewerId)
    })
    if (replacingExpiredLiveActivity) live.removeBookmark(sourceGroupId)
    analyticsClient?.track('activity_created', 'local', locale)
    closeLiveActivity()
  }

  const createGroup = (name: string, friendNames: string[], currency: CurrencyCode) => {
    setState(current => createLocalActivity(current, name, friendNames, currency))
    analyticsClient?.track('activity_created', 'local', locale)
    setInstallPromptPending(markInstallPromptPending())
    if (friendNames.length > 0) analyticsClient?.track('friend_added', 'local', locale)
    setModal(null)
  }

  const changeActivityCurrency = async (currency: CurrencyCode) => {
    if (!activeGroup || currency === activityCurrency(activeGroup)) return
    analyticsClient?.track('currency_selected', liveActivity ? 'live' : 'local', locale, currency)
    const message = t('feedback.currencyChanged', { currency: currencyLabel(currency, locale) })
    if (liveActivity) {
      await live.save(
        { ...liveActivity, group: changeMainCurrency(liveActivity.group, currency) },
        message,
        JSON.stringify(['change-currency', currency]),
      )
      return
    }
    setState(current => updateLocalActivityCurrency(current, activeGroup.id, currency))
    setActivityFeedback({ groupId: activeGroup.id, message })
  }

  const changeExchangeRates = async (rates: ExchangeRates) => {
    const message = t('feedback.ratesUpdated')
    if (liveActivity) {
      const saved = await live.save(applyExchangeRates(liveActivity, rates), message, JSON.stringify(['change-rates', rates.values]))
      if (saved) analyticsClient?.track('exchange_rate_changed', 'live', locale)
      return saved
    }
    const groupId = selectedGroup!.id
    setState(current => applyLocalExchangeRates(current, groupId, rates))
    analyticsClient?.track('exchange_rate_changed', 'local', locale)
    setActivityFeedback({ groupId, message })
    return true
  }

  const changeActivityCategories = async (change: CategoryChange) => {
    const event = categoryMutationEvent(activeGroup, change)
    const saved = await persistCategoryChange({
    activeGroup, activeExpenses, liveActivity, editable: live.editable, saveLive: live.save,
    setState, setFeedback: setActivityFeedback, message: t('categories.saved'),
    }, change)
    if (saved) analyticsClient?.track(event, analyticsSurface, locale)
    return saved
  }

  const addFriends = async (names: string[]) => {
    if (!activeGroup) return
    const existingExpenseCount = spendingExpenses(activeExpenses).length
    const people = formatLocalizedList(names, locale)
    const addedFriendsFeedback = existingExpenseCount
      ? t(names.length === 1 ? 'friends.addedFutureOne' : 'friends.addedFutureMany', {
          people,
          count: existingExpenseCount,
          expenseUnit: t(existingExpenseCount === 1 ? 'friends.expenseOne' : 'friends.expenseMany'),
        })
      : t(names.length === 1 ? 'friends.addedOne' : 'friends.addedMany', { people })
    if (liveActivity) {
      const newFriends = createActivityFriends(names, liveActivity.friends.length)
      const saved = await live.save({
        ...liveActivity,
        friends: [...liveActivity.friends, ...newFriends],
        group: { ...liveActivity.group, memberIds: [...liveActivity.group.memberIds, ...newFriends.map(friend => friend.id)] },
      }, addedFriendsFeedback, JSON.stringify(['add-friends', names]))
      if (saved) {
        analyticsClient?.track('friend_added', 'live', locale)
        setModal(null)
      }
      return
    }
    setState(current => addLocalFriends(current, activeGroup.id, names))
    analyticsClient?.track('friend_added', 'local', locale)
    setActivityFeedback({ groupId: activeGroup.id, message: addedFriendsFeedback })
    setModal(null)
  }

  const removeFriend = async () => {
    /* v8 ignore next -- The dialog exists only for an active member; offline and pending actions are disabled (covered in UI tests). */
    if (!activeGroup || !removingFriend || liveEditBlocked || live.saving) return
    const message = t('removeFriend.removed', { name: removingFriend.name })
    if (liveActivity) {
      const snapshot = removeActivityFriend(liveActivity, removingFriend.id)
      /* v8 ignore next -- Only active non-original members expose removal; domain idempotency is tested separately. */
      if (!snapshot) return
      const saved = await live.save(snapshot, message, JSON.stringify(['remove-friend', removingFriend.id]))
      if (!saved) {
        setFriendRemovalError(t('removeFriend.retry'))
        return
      }
    } else {
      setState(current => removeLocalFriend(current, activeGroup.id, removingFriend.id))
      setActivityFeedback({ groupId: activeGroup.id, message })
    }
    analyticsClient?.track('friend_removed', liveActivity ? 'live' : 'local', locale)
    setFriendRemoval(null)
  }

  const restoreFriend = async (member: { id: string; name: string }) => {
    /* v8 ignore next -- Restore is available only in an editable activity. */
    if (!activeGroup || liveEditBlocked || live.saving) return
    const message = t('members.restored', { name: member.name })
    if (liveActivity) {
      const snapshot = restoreActivityFriend(liveActivity, member.id)
      /* v8 ignore next -- Only inactive members expose Restore; domain idempotency is tested separately. */
      if (snapshot) await live.save(snapshot, message, JSON.stringify(['restore-friend', member.id]))
    } else {
      setState(current => removeLocalFriend(current, activeGroup.id, member.id, true))
      setActivityFeedback({ groupId: activeGroup.id, message })
    }
  }

  const requestFriendRemoval = (member: { id: string }) => {
    /* v8 ignore next -- Only an active activity renders a member-removal action. */
    if (!activeIdentityScope) return
    setFriendRemovalError(null)
    setFriendRemoval({ scope: activeIdentityScope, memberId: member.id })
  }

  /** Counts one save, and its use of another currency. Only an entry typed in another currency has an original. */
  const trackEntrySave = (event: 'expense_added' | 'settlement_recorded', entries: Expense[], surface: AnalyticsSurface) => {
    analyticsClient?.track(event, surface, locale)
    if (entries.some(entry => entry.original)) analyticsClient?.track(FOREIGN_ENTRY_EVENTS[event], surface, locale)
  }

  const addExpense = async (expense: Expense, categorySuggestion?: CategorySuggestionOutcome, rates?: ExchangeRates) => {
    const trackCategorySuggestion = (surface: AnalyticsSurface) => {
      if (categorySuggestion) analyticsClient?.track(`category_suggestion_${categorySuggestion}`, surface, locale)
    }
    if (liveActivity) {
      const activity = rates ? applyExchangeRates(liveActivity, rates) : liveActivity
      const saved = await live.save(
        { ...activity, expenses: [expense, ...activity.expenses] },
        t('live.addedExpense', { title: expense.title }),
        JSON.stringify(['add-expense', expense.title, expense.amount, expense.payerId, expense.splitMethod, expense.shares, ...currencyKey(expense, rates)]),
      )
      if (saved) {
        trackEntrySave('expense_added', [expense], 'live')
        trackCategorySuggestion('live')
        closeExpenseModal()
      }
      return
    }
    setState(current => addLocalExpense(rates ? applyLocalExchangeRates(current, expense.groupId, rates) : current, expense))
    trackEntrySave('expense_added', [expense], 'local')
    trackCategorySuggestion('local')
    setEditingExpense(null)
    setModal(null)
  }

  const addExpenses = async (expenses: Expense[], rates?: ExchangeRates) => {
    /* v8 ignore next -- The validated batch result and disabled empty review action enforce this invariant. */
    if (expenses.length === 0) return
    if (liveActivity) {
      const current = rates ? applyExchangeRates(liveActivity, rates) : liveActivity
      const saved = await live.save(
        { ...current, expenses: [...expenses, ...current.expenses] },
        t('live.addedExpenses', { count: expenses.length }),
        JSON.stringify(['add-expenses', expenses.map(item => [item.title, item.amount, item.payerId, item.splitMethod, item.shares, ...currencyKey(item)]), ...(rates ? [rates.values] : [])]),
      )
      if (saved) {
        trackEntrySave('expense_added', expenses, 'live')
        closeExpenseModal()
      }
      return
    }
    setState(current => addLocalExpenses(rates ? applyLocalExchangeRates(current, expenses[0].groupId, rates) : current, expenses))
    trackEntrySave('expense_added', expenses, 'local')
    setActivityFeedback({ groupId: expenses[0].groupId, message: t('feedback.addedExpenses', { count: expenses.length }) })
    closeExpenseModal()
  }

  const updateExpense = async (expense: Expense, _categorySuggestion?: CategorySuggestionOutcome, rates?: ExchangeRates) => {
    if (liveActivity) {
      const activity = rates ? applyExchangeRates(liveActivity, rates) : liveActivity
      const saved = await live.save({
        ...activity,
        expenses: activity.expenses.map(item => item.id === expense.id ? expense : item),
      }, t('live.updatedExpense', { title: expense.title }), JSON.stringify(['update-expense', expense.id, expense.title, expense.amount, expense.payerId, expense.splitMethod, expense.shares, ...currencyKey(expense, rates)]))
      if (saved) closeExpenseModal()
      return
    }
    setState(current => updateLocalExpense(rates ? applyLocalExchangeRates(current, expense.groupId, rates) : current, expense))
    setActivityFeedback({ groupId: expense.groupId, message: t('feedback.updatedExpense', { title: expense.title }) })
    setEditingExpense(null)
    setModal(null)
  }

  const openNewExpense = () => {
    setEditingExpense(null)
    setModal('expense')
  }

  const openEditExpense = (expense: Expense) => {
    setEditingExpense(expense)
    setModal('expense')
  }

  const closeExpenseModal = () => {
    setEditingExpense(null)
    setModal(null)
  }

  const openSettleUp = (settlement: Settlement) => {
    setSettlingDirection(settlement)
    setModal('settlement')
  }

  const closeSettleUpModal = () => {
    setSettlingDirection(null)
    setModal(null)
  }

  const recordSettlement = async (payment: Expense, settlement: Settlement, rates?: ExchangeRates) => {
    const group = rates ? { ...activeGroup!, rates } : activeGroup!
    const paid = paidAmountLabel(group, payment, currencyView(group, []), currenciesInUse(group, activeExpenses), locale)
    const message = t('feedback.settlement', { from: settlement.from.name, to: settlement.to.name, amount: paid })
    if (liveActivity) {
      const current = rates ? applyExchangeRates(liveActivity, rates) : liveActivity
      const saved = await live.save(
        { ...current, expenses: [payment, ...current.expenses] },
        message,
        JSON.stringify(['settlement', payment.amount, payment.payerId, payment.shares, ...currencyKey(payment, rates)]),
      )
      if (saved) {
        trackEntrySave('settlement_recorded', [payment], 'live')
        closeSettleUpModal()
      }
      return
    }
    setState(current => addLocalExpense(rates ? applyLocalExchangeRates(current, payment.groupId, rates) : current, payment))
    trackEntrySave('settlement_recorded', [payment], 'local')
    setActivityFeedback({ groupId: payment.groupId, message })
    closeSettleUpModal()
  }

  const confirmRequest = async (request: ConfirmationRequest) => {
    setConfirmationBusy(true)
    try {
      const confirmed = await request.onConfirm()
      if (confirmed !== false) setConfirmation(null)
    } finally {
      setConfirmationBusy(false)
    }
  }

  const endLiveActivity = (end: NonNullable<typeof live.end>) => {
    setConfirmation({
      title: t('confirm.endLiveTitle'),
      description: t('confirm.endLive'),
      confirmLabel: t('confirm.endLiveAction'),
      onConfirm: end,
    })
  }

  const deleteExpense = (expense: Expense) => {
    const label = isSettlementPayment(expense) ? t('confirm.deleteSettlementLabel') : t('confirm.deleteExpenseLabel', { title: expense.title })
    setConfirmation({
      title: t('confirm.deleteExpenseTitle'),
      description: t('confirm.deleteExpense', { label }),
      confirmLabel: t('confirm.deleteAction'),
      onConfirm: async () => {
        if (liveActivity) {
          await live.save(
            { ...liveActivity, expenses: liveActivity.expenses.filter(item => item.id !== expense.id) },
            t('live.deletedExpense', { title: expense.title }),
            JSON.stringify(['delete-expense', expense.id]),
          )
          return
        }
        setState(current => deleteLocalExpense(current, expense.id))
      },
    })
  }

  const deleteActivity = (group: ActivityGroup) => {
    setConfirmation({
      title: t('confirm.deleteActivityTitle'),
      description: t('confirm.deleteActivity', { name: group.name }),
      confirmLabel: t('confirm.deleteAction'),
      onConfirm: () => {
        const deletingSelectedActivity = selectedGroup?.id === group.id
        const deletingOpenLiveActivity = bookmarkedLiveGroupId === group.id
        setState(current => deleteLocalActivity(current, group.id))
        setActivityIdentities(current => removeActivityIdentity(current, `local:${group.id}`))
        setViewCurrencies(current => setViewCurrency(current, `local:${group.id}`, null))
        setActivityFeedback(null)
        live.removeBookmark(group.id)
        if (deletingOpenLiveActivity) closeLiveActivity()
        if (deletingSelectedActivity) setQuery('')
      },
    })
  }

  const resetData = () => {
    setConfirmation({
      title: t('confirm.resetTitle'),
      description: t('confirm.reset'),
      confirmLabel: t('confirm.resetAction'),
      onConfirm: () => {
        setState(EMPTY_STATE)
        setActivityIdentities({})
        setViewCurrencies({})
        live.clearBookmarks()
        setQuery('')
      },
    })
  }

  return (
    <div className="app-shell">
      <Sidebar
        groups={state.groups}
        selectedId={live.credentials ? bookmarkedLiveGroupId : selectedGroup?.id ?? null}
        liveActivityCodes={liveActivityCodes}
        activityBalances={activityBalances}
        shownBalances={shownBalances}
        open={navigationOpen}
        onOpenChange={setNavigationOpen}
        onSelect={openActivity}
        onCreate={() => {
          if (live.credentials) closeLiveActivity()
          setModal('group')
        }}
        onJoin={() => setModal('join')}
        onShowChangelog={openChangelog}
        onSendFeedback={() => openFeedback()}
        onShowAgentGuide={() => {
          trackAgentEvent('agent_guide_opened_sidebar')
          setAgentGuide({ kind: 'general' })
        }}
        hasUnreadChangelog={changelogState.unread}
        onDelete={deleteActivity}
        onReset={resetData}
      />
      <div className="workspace">
        <Topbar
          query={query}
          setQuery={setQuery}
          onSettings={() => setModal('identity')}
          activityName={displayedGroup?.name}
          activityEmoji={displayedGroup?.emoji}
          activityDetail={displayedGroup ? t('nav.memberCount', {
            count: displayedMemberCount,
            unit: t(displayedMemberCount === 1 ? 'common.person' : 'common.people'),
          }) : undefined}
        />
        {installPromptPending && installGuide ? <InstallPromptCard guide={installGuide} onShown={trackInstallPromptShown} onClose={closeInstallPrompt} /> : null}
        {live.credentials && !isStandalonePwa() ? <BrowserToPwaHandoff url={window.location.href} /> : null}
        {live.credentials ? (
          <>
            <LiveActivityStatusBanner
              state={live.connectionState!}
              code={liveSession?.record.code ?? live.mirror?.code}
              notice={live.saving ? t('live.saving') : displayedLiveNotice}
              browserOnline={live.browserOnline}
              refreshing={live.loading}
              hasBookmark={Boolean(bookmarkedLiveGroupId)}
              onBack={closeLiveActivity}
              onRefresh={live.refresh}
              onDuplicate={live.connectionState === 'cached' && liveActivity
                ? () => {
                    setLiveIdentityMode('live-copy')
                    setModal('live-identity')
                  }
                : undefined}
              onContinueLocally={live.connectionState === 'expired' && liveActivity
                ? () => {
                    setLiveIdentityMode('live-recovery')
                    setModal('live-identity')
                  }
                : undefined}
            />
            {liveActivity ? (
              <GroupDashboard
                key={liveActivity.group.id}
                onSwitchActivity={() => setNavigationOpen(true)}
                onCategoriesChange={live.editable ? changeActivityCategories : undefined}
                onCategorySummaryOpen={() => analyticsClient?.track('category_summary_opened', 'live', locale)}
                group={liveActivity.group}
                members={liveMembers}
                expenses={liveActivity.expenses}
                query={query}
                activityFeedback={activityFeedback?.groupId === liveActivity.group.id ? activityFeedback.message : null}
                readOnly={!live.editable}
                readOnlyLabel={t('dashboard.editingPaused')}
                currentMemberId={activeMemberId}
                currentUserLabel={activeMember?.name ?? getSharedActivitySender(liveActivity).name}
                onCurrentMemberChange={changeActiveMember}
                statusLabel={connectedLiveSession
                  ? t('dashboard.liveRevision', { revision: connectedLiveSession.record.revision })
                  : t('dashboard.savedRevision', { revision: live.mirror!.revision })}
                statusShortLabel={t(connectedLiveSession ? 'dashboard.liveShort' : 'dashboard.savedShort')}
                viewCurrency={viewCurrency}
                onViewCurrencyChange={changeViewCurrency}
                ratesClient={ratesClient}
                onRatesChange={live.editable ? changeExchangeRates : undefined}
                onCurrencyChange={live.editable ? changeActivityCurrency : undefined}
                onShareQr={live.editable && liveSession ? () => sharing.openCurrentLiveQr(liveSession) : undefined}
                onCopyShareLink={live.editable && liveSession ? () => sharing.copyCurrentLiveLink(liveSession) : undefined}
                onUseWithAgent={live.editable && liveSession
                  ? () => {
                    trackAgentEvent('agent_guide_opened_share')
                    setAgentGuide({ kind: 'activity', name: liveActivity.group.name, code: liveSession.credentials.code })
                  }
                  : undefined}
                onEndLive={live.editable && liveEnd ? () => endLiveActivity(liveEnd) : undefined}
                onShareSummary={() => sharing.shareGroup(liveActivity.group, liveMembers, liveActivity.expenses, 'live', liveSession)}
                onExportData={() => setModal('csv-export')}
                onAddFriend={live.editable ? () => setModal('friend') : undefined}
                onRemoveFriend={live.editable ? requestFriendRemoval : undefined}
                onRestoreFriend={live.editable ? restoreFriend : undefined}
                onAddExpense={live.editable ? openNewExpense : undefined}
                onSettleUp={live.editable ? openSettleUp : undefined}
                onEditExpense={live.editable ? openEditExpense : undefined}
                onDeleteExpense={live.editable ? deleteExpense : undefined}
              />
            ) : null}
          </>
        ) : selectedGroup ? (
          <GroupDashboard
            key={selectedGroup.id}
            onSwitchActivity={() => setNavigationOpen(true)}
            onCategoriesChange={changeActivityCategories}
            onCategorySummaryOpen={() => analyticsClient?.track('category_summary_opened', 'local', locale)}
            group={selectedGroup}
            members={selectedMembers}
            expenses={selectedExpenses}
            query={query}
            activityFeedback={activityFeedback?.groupId === selectedGroup.id ? activityFeedback.message : null}
            currentMemberId={activeMemberId}
            currentUserLabel={activeMember!.name}
            onCurrentMemberChange={changeActiveMember}
            viewCurrency={viewCurrency}
            onViewCurrencyChange={changeViewCurrency}
            ratesClient={ratesClient}
            onRatesChange={changeExchangeRates}
            onCurrencyChange={changeActivityCurrency}
            onShareSummary={() => sharing.shareGroup(selectedGroup, selectedMembers, selectedExpenses, 'local')}
            onExportData={() => setModal('csv-export')}
            onShareLive={canOfferLive() ? () => sharing.openLiveShare(selectedGroup, selectedMembers, selectedExpenses) : undefined}
            onAddFriend={() => setModal('friend')}
            onRemoveFriend={requestFriendRemoval}
            onRestoreFriend={restoreFriend}
            onAddExpense={openNewExpense}
            onSettleUp={openSettleUp}
            onEditExpense={openEditExpense}
            onDeleteExpense={deleteExpense}
          />
        ) : <FreshStart onCreate={() => setModal('group')} onJoin={() => setModal('join')} />}
      </div>
      {modal === 'group' ? <CreateGroupModal
        onClose={() => setModal(null)}
        onCurrencySelect={currency => analyticsClient?.track('currency_selected', 'local', locale, currency)}
        onSave={createGroup}
      /> : null}
      {modal === 'friend' ? <AddFriendModal hasRemovedFriends={Boolean(activeGroup?.inactiveMemberIds?.length)} existingExpenseCount={spendingExpenses(activeExpenses).length} onClose={() => setModal(null)} onSave={addFriends} saving={live.saving || liveEditBlocked} /> : null}
      {removingFriend && activeGroup ? <RemoveFriendModal
        member={removingFriend} group={activeGroup} expenses={activeExpenses} live={Boolean(live.credentials)}
        busy={live.saving} readOnly={liveEditBlocked} error={friendRemovalError}
        onClose={() => setFriendRemoval(null)} onRemove={removeFriend}
      /> : null}
      {modal === 'expense' && activeGroup ? (
        <ExpenseModal
          onCategoriesChange={liveEditBlocked ? undefined : changeActivityCategories}
          onCategorySelect={() => analyticsClient?.track('category_selected', analyticsSurface, locale)}
          activityExpenses={activeExpenses}
          ratesClient={ratesClient}
          group={activeGroup}
          members={activeMembers}
          expense={editingExpense ?? undefined}
          aiExpenseClient={aiFeedback.aiExpenseClient}
          receiptClient={aiFeedback.receiptClient}
          currentMemberId={activeMemberId}
          onCurrentMemberChange={changeActiveMember}
          onEntryTabSelect={tab => analyticsClient?.track(EXPENSE_INPUT_TAB_EVENTS[tab], analyticsSurface, locale)}
          onReceiptConfirmed={analyticsClient
            ? trackReceiptConfirmed.bind(null, analyticsClient, analyticsSurface, locale)
            : undefined}
          onClose={closeExpenseModal}
          onSave={editingExpense ? updateExpense : addExpense}
          onDelete={editingExpense ? () => {
            closeExpenseModal()
            deleteExpense(editingExpense)
          } : undefined}
          onSaveMany={addExpenses}
          saving={live.saving || liveEditBlocked}
        />
      ) : null}
      {modal === 'settlement' && activeGroup && settlingDirection ? <SettleUpModal group={activeGroup} settlement={settlingDirection} members={activeMembers} expenses={activeExpenses} initialCurrency={currencyView(activeGroup, activeExpenses, viewCurrency).currency} ratesClient={ratesClient} onClose={closeSettleUpModal} onSave={recordSettlement} saving={live.saving || liveEditBlocked} /> : null}
      {modal === 'live-identity' && liveActivity && liveIdentityMode ? <LiveActivityIdentityModal members={liveMembers} mode={liveIdentityMode} onClose={() => { setModal(null); setLiveIdentityMode(null) }} onSave={viewerId => saveLiveActivityCopy(liveActivity, liveIdentityMode, viewerId)} /> : null}
      {modal === 'join' ? <JoinActivityModal onClose={() => setModal(null)} onJoin={joinSharedActivity} /> : null}
      {modal === 'csv-export' && activeGroup ? <Suspense fallback={null}><CsvExportModal group={activeGroup} members={activeMembers} expenses={activeExpenses} currentMemberId={activeMemberId} onClose={() => setModal(null)} onDownloaded={handleCsvDownloaded} /></Suspense> : null}
      {qrShare ? <Suspense fallback={null}><LiveActivityQrModal groupName={qrShare.groupName} url={qrShare.url} activityCode={qrShare.activityCode} onClose={sharing.closeQrShare} onCopy={() => sharing.copyQrLink(qrShare)} onShare={() => sharing.shareQrLink(qrShare)} /></Suspense> : null}
      {changelogState.open ? <Suspense fallback={null}><ChangelogModal onClose={closeChangelog} /></Suspense> : null}
      {modal === 'feedback' ? <Suspense fallback={null}><FeedbackModal
        client={feedbackClient}
        initialRating={feedbackInitialRating}
        release={LATEST_CHANGELOG_ID}
        surface={analyticsSurface}
        onClose={closeFeedback}
        onSubmitted={finishFeedback}
      /></Suspense> : null}
      {confirmation ? (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          busy={confirmationBusy}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => confirmRequest(confirmation)}
        />
      ) : null}
      {!identity || modal === 'identity' ? <IdentityModal initialName={identity?.name} onClose={identity ? () => setModal(null) : undefined} onSave={name => {
        if (!identity) {
          markLatestChangelogSeen()
          setChangelogState({ open: false, unread: false })
        }
        setIdentity(createIdentity(name))
        setModal(null)
      }} /> : null}
      {identity ? <AgentLinkGate identityName={identity.name} onAnalytics={trackAgentEvent} /> : null}
      {identity && agentGuide ? <Suspense fallback={null}><AgentGuideModal
        target={agentGuide}
        onCopied={trackAgentEvent}
        onClose={() => setAgentGuide(null)}
        onSendFeedback={() => {
          setAgentGuide(null)
          openFeedback()
        }}
      /></Suspense> : null}
      {ratingPromptTrigger && feedbackClient ? <Suspense fallback={null}><RatingPrompt
        key={ratingPromptTrigger}
        client={feedbackClient}
        release={LATEST_CHANGELOG_ID}
        surface={analyticsSurface}
        onDismiss={closeRatingPrompt}
        onAddNote={openFeedbackFromRatingPrompt}
        onSubmitted={finishFeedback}
      /></Suspense> : null}
      {feedbackNotice ? <div className="app-toast" role="status"><CheckCircle2 size={18} /><span>{feedbackNotice}</span></div> : null}
    </div>
  )
}

export default function App(props: AppProps = {}) {
  const [queryClient] = useState(createAppQueryClient)
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <LocalizationProvider><LocalizedApp {...props} /></LocalizationProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
