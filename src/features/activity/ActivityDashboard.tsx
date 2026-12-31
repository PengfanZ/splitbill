import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Ellipsis,
  Plus,
  Radio,
  ReceiptText,
  Share2,
  Tag,
  Trash2,
} from 'lucide-react'
import { Avatar } from '../../components/AppShell'
import { Button, IconButton } from '../../components/Button'
import { ModalShell } from '../../components/Dialog'
import { PAGE_SWIPE_QUERY, trackTouchDrag, type Drag, type DragDirection } from '../../components/touchDrag'
import { activityCurrency, type CurrencyCode } from '../../domain/currency'
import { currenciesInUse, currencyView, formatInView, paidAmountLabel, type CurrencyView } from '../../domain/exchange'
import { compareByPaidAtDesc, expensePaidAt, getSettlementRecipientId, isSettlementPayment, money, spendingExpenses } from '../../domain/expenses'
import { activeActivityMembers, isInactiveMember } from '../../domain/memberRemoval'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member, Settlement } from '../../domain/models'
import { balancesInView, expenseInView, expenseNetInView, settlementsInView } from '../../domain/viewAmounts'
import { useLocalization } from '../../i18n/LocalizationContext'
import { ExchangeRatesForm } from '../exchangeRates/ExchangeRatesForm'
import { exchangeRatesClient, type RatesClient } from '../exchangeRates/ratesApi'
import { ViewCurrencyMenu } from '../exchangeRates/ViewCurrencyMenu'
import { formatLocalizedDay, formatLocalizedList, formatLocalizedTime, localDayKey } from '../../i18n/localization'
import { ShareActivityMenu } from '../sharing/ShareActivityMenu'
import { ActivityCurrencyControl } from './ActivityCurrencyControl'
import { ActivityIdentityControl } from './ActivityIdentityControl'
import { categoryLabel, expenseCategory, type CategoryChange } from '../../domain/categories'
import { CategorySummary } from '../categories/CategorySummary'
import { CategoryManager } from '../categories/CategoryManager'
import './dashboard.css'
import './expenseList.css'

type DashboardView = 'expenses' | 'balances' | 'categories'
/** In the order of their tabs, which is also the order a swipe goes through them. */
const DASHBOARD_VIEWS: DashboardView[] = ['expenses', 'balances', 'categories']

/** The viewer's own label is a name only when they chose to see the activity as a named member. */
function useViewerNaming(currentUserLabel?: string) {
  const { t } = useLocalization()
  const named = Boolean(currentUserLabel && currentUserLabel !== 'You' && currentUserLabel !== t('common.you'))
  return { named, label: currentUserLabel ?? t('common.you') }
}

function AvatarStack({ members, limit = 5, className }: { members: Member[]; limit?: number; className?: string }) {
  const hidden = members.length - limit
  return (
    <span className={className ? `avatar-stack ${className}` : 'avatar-stack'} aria-hidden="true">
      {members.slice(0, limit).map(member => <Avatar key={member.id} member={member} size="sm" />)}
      {hidden > 0 ? <span className="avatar-stack-more">+{hidden}</span> : null}
    </span>
  )
}

export function ActivitySummary({ expenses, members = [], currency = 'USD', view = { main: currency, currency, rate: 1 }, viewSwitch, currentMemberId = 'me', currentUserLabel, onSettle }: {
  expenses: Expense[]
  members?: Member[]
  currency?: CurrencyCode
  view?: CurrencyView
  /** Changes the currency amounts are shown in. */
  viewSwitch?: ReactNode
  currentMemberId?: string | null
  currentUserLabel?: string
  /** Receives the suggested payments between the viewer and other people. */
  onSettle?: (settlements: Settlement[]) => void
}) {
  const { locale, t } = useLocalization()
  const viewer = useViewerNaming(currentUserLabel)
  const { balance, paid, share, total } = useMemo(() => {
    let total = 0
    let paid = 0
    let share = 0
    for (const expense of spendingExpenses(expenses)) {
      const { amount, shares } = expenseInView(expense, view)
      total += amount
      if (currentMemberId && expense.payerId === currentMemberId) paid += amount
      if (currentMemberId) share += shares[currentMemberId] ?? 0
    }
    return {
      balance: currentMemberId ? balancesInView(expenses, view).get(currentMemberId) ?? 0 : 0,
      paid,
      share,
      total,
    }
  }, [currentMemberId, expenses, view])
  const settlements = useMemo(() => settlementsInView(members, expenses, view).map(({ settlement }) => settlement), [expenses, members, view])

  const balanceLabel = !currentMemberId
    ? t('activityIdentity.choose')
    : viewer.named
    ? t(balance > 0 ? 'dashboard.memberIsOwed' : balance < 0 ? 'dashboard.memberOwesBalance' : 'dashboard.memberBalance', { name: viewer.label })
    : t(balance > 0 ? 'dashboard.youAreOwed' : balance < 0 ? 'dashboard.youOwe' : 'dashboard.yourBalance')
  const balanceTone = !currentMemberId ? '' : balance > 0 ? 'positive' : balance < 0 ? 'negative' : 'settled'
  const incoming = settlements.filter(settlement => settlement.to.id === currentMemberId)
  const outgoing = settlements.filter(settlement => settlement.from.id === currentMemberId)
  const counterparts = incoming.length ? incoming.map(settlement => settlement.from) : outgoing.map(settlement => settlement.to)
  const names = formatLocalizedList(counterparts.map(member => member.name), locale)
  const settleCopy = incoming.length
    ? t(viewer.named
      ? counterparts.length === 1 ? 'dashboard.oweMemberSummaryOne' : 'dashboard.oweMemberSummary'
      : counterparts.length === 1 ? 'dashboard.oweYouSummaryOne' : 'dashboard.oweYouSummary', { names, name: viewer.label })
    : t(viewer.named ? 'dashboard.memberOwesSummary' : 'dashboard.youOweSummary', { names, name: viewer.label })

  return (
    <section className="balance-card" aria-label={t('dashboard.summaryLabel')}>
      <div className="balance-card-main">
        <div className="balance-card-balance">
          <span>{balanceLabel}</span>
          <strong className={balanceTone}>{currentMemberId ? formatInView(balance, view, locale) : '—'}</strong>
        </div>
        {viewSwitch}
        <dl className="balance-card-stats">
          <div><dt>{t('dashboard.totalSpent')}</dt><dd>{formatInView(total, view, locale)}</dd></div>
          <div><dt>{currentMemberId ? t('dashboard.paid', { name: viewer.label }) : t('activityIdentity.choose')}</dt><dd>{currentMemberId ? formatInView(paid, view, locale) : '—'}</dd></div>
          <div><dt>{viewer.named ? t('dashboard.memberShare', { name: viewer.label }) : t('dashboard.yourShare')}</dt><dd>{currentMemberId ? formatInView(share, view, locale) : '—'}</dd></div>
        </dl>
      </div>
      {onSettle && counterparts.length ? (
        <button type="button" className="balance-card-settle" onClick={() => onSettle(incoming.length ? incoming : outgoing)}>
          <AvatarStack members={counterparts} />
          <span className="balance-card-settle-copy">{settleCopy}</span>
          <span className={`balance-card-settle-action${incoming.length ? ' positive' : ''}`}>{t('dashboard.settleUp')}<ChevronRight size={16} aria-hidden="true" /></span>
        </button>
      ) : null}
    </section>
  )
}

/** Colors a settlement from the viewer's side: money coming to them, money they pay, or neither. */
function settlementTone(settlement: Settlement, currentMemberId: string | null) {
  if (!currentMemberId) return undefined
  if (settlement.to.id === currentMemberId) return 'settlement-amount--incoming'
  if (settlement.from.id === currentMemberId) return 'settlement-amount--outgoing'
  return undefined
}

export function SettlementDirections({ members, expenses, currency = 'USD', view = { main: currency, currency, rate: 1 }, currentMemberId = 'me', currentUserLabel, headingId, highlighted = false, onSettleUp }: { members: Member[]; expenses: Expense[]; currency?: CurrencyCode; view?: CurrencyView; currentMemberId?: string | null; currentUserLabel?: string; headingId?: string; highlighted?: boolean; onSettleUp?: (settlement: Settlement) => void }) {
  const { locale, t } = useLocalization()
  const settlements = useMemo(() => settlementsInView(members, expenses, view), [expenses, members, view])
  const currentUserOwes = currentUserLabel && currentUserLabel !== 'You' && currentUserLabel !== t('common.you')
    ? t('dashboard.memberOwes', { name: currentUserLabel })
    : t('dashboard.youOwe')

  return (
    <section className={`content-section settlements-panel${highlighted ? ' settlements-panel--highlighted' : ''}`}>
      <div className="section-heading"><h2 id={headingId} tabIndex={headingId ? -1 : undefined}>{t('dashboard.whoOwes')}</h2><span className="section-meta">{t('dashboard.suggestedSettlements')}</span></div>
      <div className="balance-list">
        {settlements.length ? settlements.map(({ settlement, shown }) => (
          <div className="balance-row settlement-row" key={`${settlement.from.id}-${settlement.to.id}`}>
            <span className="settlement-avatars"><Avatar member={settlement.from} size="sm" /><i>→</i><Avatar member={settlement.to} size="sm" /></span>
            <span className="row-copy"><b>{currentMemberId && settlement.from.id === currentMemberId ? `${currentUserOwes} ${settlement.to.name}` : t('dashboard.owesPerson', { from: settlement.from.name, to: settlement.to.name })}</b><small>{t('dashboard.suggestedPayment')}</small></span>
            <span className="settlement-action"><strong className={settlementTone(settlement, currentMemberId)}>{formatInView(shown, view, locale)}</strong>{onSettleUp ? <Button className="settle-up-button" onClick={() => onSettleUp(settlement)}>{t('dashboard.settleUp')}</Button> : null}</span>
          </div>
        )) : <div className="all-settled"><span><Check size={18} /></span><div><b>{t('dashboard.everyoneSettled')}</b><p>{t('dashboard.addExpensePrompt')}</p></div></div>}
      </div>
    </section>
  )
}

type ExpenseDay = { key: string; label: string; expenses: Expense[] }

/** Newest payment day first, latest payment first within a day; expenses without a readable date keep their order at the end. */
function groupExpensesByDay(expenses: Expense[], label: (value: string) => string, unknownLabel: string, timeZone: string): ExpenseDay[] {
  const days = new Map<string, ExpenseDay>()
  const dated = expenses
    .map((expense, index) => ({ expense, index, key: localDayKey(expensePaidAt(expense), timeZone) }))
    .sort((a, b) => a.key === b.key
      ? compareByPaidAtDesc(a.expense, b.expense) || a.index - b.index
      : a.key === null ? 1 : b.key === null ? -1 : b.key.localeCompare(a.key))
  for (const { expense, key } of dated) {
    const dayKey = key ?? 'unknown'
    const day = days.get(dayKey) ?? { key: dayKey, label: key ? label(expensePaidAt(expense)) : unknownLabel, expenses: [] }
    day.expenses.push(expense)
    days.set(dayKey, day)
  }
  return [...days.values()]
}

export function ExpenseList({ expenses, members, group, inactiveMembers = [], currency = 'USD', view = { main: currency, currency, rate: 1 }, inUse = [currency], query, readOnly = false, currentMemberId = null, currentUserLabel, hideTitle = false, onEditExpense, onDeleteExpense }: {
  group?: ActivityGroup
  /** Keeps the heading for screen readers when a visible tab already names the list. */
  hideTitle?: boolean
  currentMemberId?: string | null
  currentUserLabel?: string
  expenses: Expense[]
  members: Member[]
  inactiveMembers?: Member[]
  currency?: CurrencyCode
  view?: CurrencyView
  /** Every currency used in the activity, including by expenses this list leaves out. */
  inUse?: CurrencyCode[]
  query: string
  readOnly?: boolean
  onEditExpense?: (expense: Expense) => void
  onDeleteExpense?: (expense: Expense) => void
}) {
  const { locale, t, timeZone, formatDateTime } = useLocalization()
  const memberMap = useMemo(() => new Map(members.map(member => [member.id, member])), [members])
  const normalizedQuery = query.toLowerCase()
  const namedViewer = useViewerNaming(currentUserLabel).named
  const rowIdPrefix = useId()
  const visible = useMemo(() => expenses.filter(expense => {
    if (expense.title.toLowerCase().includes(normalizedQuery)) return true
    if (!isSettlementPayment(expense)) return false
    const recipientId = getSettlementRecipientId(expense)
    return [memberMap.get(expense.payerId)?.name, recipientId ? memberMap.get(recipientId)?.name : undefined]
      .some(name => name?.toLowerCase().includes(normalizedQuery))
  }), [expenses, memberMap, normalizedQuery])
  const days = useMemo(
    () => groupExpensesByDay(visible, value => formatLocalizedDay(value, locale, timeZone), t('dashboard.dateUnknown'), timeZone),
    [locale, t, timeZone, visible],
  )

  const renderExpense = (expense: Expense) => {
    const payer = memberMap.get(expense.payerId) ?? CURRENT_USER
    const settlementRecipientId = getSettlementRecipientId(expense)
    const settlementRecipient = settlementRecipientId ? memberMap.get(settlementRecipientId) : undefined
    const settlementPayment = isSettlementPayment(expense)
    const paidAmount = group ? paidAmountLabel(group, expense, view, inUse, locale) : money(expense.amount, currency, locale)
    const removedNames = inactiveMembers.filter(member => expense.payerId === member.id || Object.hasOwn(expense.shares, member.id)).map(member => member.name)
    const participantCount = Object.keys(expense.shares).length
    const storedTimestamp = expense.updatedAt ?? expense.createdAt
    const localizedTimestamp = formatDateTime(storedTimestamp)
    const recordedLabel = localizedTimestamp
      ? t(expense.updatedAt ? 'expense.editedAt' : 'expense.createdAt', { date: localizedTimestamp })
      : storedTimestamp === 'Just now' ? t('expense.timeUnavailable') : storedTimestamp
    const paidAt = expensePaidAt(expense)
    const paidTime = formatLocalizedTime(paidAt, locale, timeZone)
    const paidLabel = formatDateTime(paidAt)
    const timestampLabel = paidLabel ? `${t('expense.paidAt', { date: paidLabel })} · ${recordedLabel}` : recordedLabel
    // The quieter second time: the last edit, or the day it was added when that isn't the day it was paid.
    const timeNote = expense.updatedAt
      ? localDayKey(expense.updatedAt, timeZone) ? t('expense.editedOn', { date: formatLocalizedDay(expense.updatedAt, locale, timeZone) }) : null
      : paidTime && localDayKey(expense.createdAt, timeZone) && localDayKey(expense.createdAt, timeZone) !== localDayKey(paidAt, timeZone)
        ? t('expense.addedOn', { date: formatLocalizedDay(expense.createdAt, locale, timeZone) })
        : null
    const unknown = t('common.unknown')
    const category = group && !settlementPayment ? expenseCategory(group, expense) : null
    const viewerNet = currentMemberId && !settlementPayment ? expenseNetInView(currentMemberId, expense, view) : 0
    const viewerShareKey = viewerNet > 0
      ? namedViewer ? 'dashboard.memberLent' : 'dashboard.youLent'
      : namedViewer ? 'dashboard.memberBorrowed' : 'dashboard.youBorrowed'
    const viewerShareLabelKey = viewerNet > 0
      ? namedViewer ? 'dashboard.memberLentLabel' : 'dashboard.youLentLabel'
      : namedViewer ? 'dashboard.memberOwesLabel' : 'dashboard.youOweLabel'
    const shareTone = viewerNet > 0 ? 'lent' : 'owe'
    const detailsId = `${rowIdPrefix}-${expense.id}-details`
    const amountId = `${rowIdPrefix}-${expense.id}-amount`
    const timeId = `${rowIdPrefix}-${expense.id}-time`
    const content = <>
      <span className={`expense-icon${settlementPayment ? ' settlement-icon' : ''}`}>{settlementPayment ? <CircleDollarSign size={18} /> : <ReceiptText size={18} />}</span>
      <span className="row-copy">
        <b>{settlementPayment ? t('dashboard.paidPerson', { payer: payer.name, recipient: settlementRecipient?.name ?? unknown }) : expense.title}</b>
        <span className="expense-meta-line">
          <small id={detailsId} className={settlementPayment ? undefined : 'expense-details-wide'}>{settlementPayment ? t('dashboard.settlementPayment') : <>{t('dashboard.paidLabel', { payer: payer.name })}<i /><span className="expense-split-method">{t(expense.splitMethod === 'equal' ? 'dashboard.splitEqually' : 'dashboard.exactSplit')} · </span>{participantCount} {t(participantCount === 1 ? 'common.person' : 'common.people')}</>}</small>
          {settlementPayment ? null : <small className="expense-details-compact" aria-hidden="true">{t('dashboard.paidAmount', { payer: payer.name, amount: paidAmount })}</small>}
          {category?.id ? <span className="expense-category-label" style={{ '--category-color': category.color } as CSSProperties}><span className="category-dot" aria-hidden="true" />{categoryLabel(category, locale)}</span> : null}
        </span>
        {paidTime ? <span className="expense-time-line" id={timeId}><time dateTime={paidAt}><span className="visually-hidden">{t('expense.paidWord')} </span>{paidTime}</time>{timeNote ? <small className="expense-time-note">{timeNote}</small> : null}</span> : null}
        {removedNames.length && !settlementPayment ? <small>{t('members.historyIncludes', { names: removedNames.join(', ') })}</small> : null}
      </span>
      <span className="expense-amount" id={amountId}><b>{paidAmount}</b>{viewerNet ? <small className={`expense-share expense-share--${shareTone}`}>{t(viewerShareKey, { name: currentUserLabel ?? '', amount: formatInView(viewerNet, view, locale) })}</small> : null}</span>
      {viewerNet ? <span className={`expense-share-compact expense-share-compact--${shareTone}`} aria-hidden="true"><small>{t(viewerShareLabelKey, { name: currentUserLabel ?? '' })}</small><b>{formatInView(viewerNet, view, locale)}</b></span> : null}
    </>
    const rowClass = `activity-row expense-entry${settlementPayment ? ' settlement-payment-row' : ''}${viewerNet ? ' expense-entry--has-share' : ''}`
    if (!readOnly && !settlementPayment && onEditExpense) {
      return <button type="button" className={`${rowClass} expense-entry--editable`} key={expense.id} title={timestampLabel} aria-label={t('dashboard.editExpense', { title: expense.title })} aria-describedby={`${detailsId} ${amountId}${paidTime ? ` ${timeId}` : ''}`} onClick={() => onEditExpense(expense)}>{content}</button>
    }
    if (!readOnly && settlementPayment && onDeleteExpense) {
      return <button type="button" className={`${rowClass} expense-entry--editable`} key={expense.id} title={timestampLabel} aria-label={t('dashboard.deletePayment', { payer: payer.name, recipient: settlementRecipient?.name ?? unknown })} aria-describedby={`${detailsId} ${amountId}${paidTime ? ` ${timeId}` : ''}`} onClick={() => onDeleteExpense(expense)}>{content}</button>
    }
    return <div className={rowClass} key={expense.id} title={timestampLabel}>{content}</div>
  }

  return (
    <section className="content-section activity-section">
      <div className="section-heading"><h2 className={hideTitle ? 'visually-hidden' : undefined}>{t('dashboard.expenses')}</h2><span className="section-meta">{visible.length} {t(visible.length === 1 ? 'dashboard.entry' : 'dashboard.entries')}</span></div>
      <div className="activity-list">
        {days.length ? days.map(day => (
          <div className="expense-day" key={day.key}>
            <h3 className="expense-day-heading">{day.label}</h3>
            {day.expenses.map(renderExpense)}
          </div>
        )) : <div className="empty-state"><ReceiptText size={22} /><p>{t(query ? 'dashboard.noMatches' : 'dashboard.noExpenses')}</p></div>}
      </div>
    </section>
  )
}

export function MembersRail({ members, group, expenses = [], currency = 'USD', view = { main: currency, currency, rate: 1 }, currentMemberId = 'me', readOnly = false, onAddFriend, onRemoveFriend, onRestoreFriend }: { members: Member[]; group?: ActivityGroup; expenses?: Expense[]; currency?: CurrencyCode; view?: CurrencyView; currentMemberId?: string | null; readOnly?: boolean; onAddFriend?: () => void; onRemoveFriend?: (member: Member) => void; onRestoreFriend?: (member: Member) => void }) {
  const { locale, t } = useLocalization()
  const active = group ? activeActivityMembers(group, members) : members
  const inactive = group ? members.filter(member => isInactiveMember(group, member.id)) : []
  const shown = balancesInView(expenses, view)
  const balances = new Map(active.map(member => [member.id, shown.get(member.id) ?? 0]))
  const largest = Math.max(0, ...[...balances.values()].map(Math.abs))
  return (
    <section className="members-panel">
      <div className="rail-heading"><h2>{t('dashboard.people')}</h2>{readOnly ? null : <Button variant="ghost" className="add-friend-button" onClick={onAddFriend}><Plus size={16} />{t('dashboard.addFriend')}</Button>}<span>{active.length}</span></div>
      <div className="member-list">{active.map(member => {
        const balance = balances.get(member.id)!
        return <div className="member-row" key={member.id}>
          <Avatar member={member} size="sm" />
          <span className="member-copy">
            <b>{member.name}{member.id === currentMemberId ? <span className="member-identity-indicator"><Check size={14} aria-label={t('dashboard.currentIdentity')} /></span> : null}</b>
            {expenses.length ? <span className="member-balance-bar" aria-hidden="true"><span className={balance > 0 ? 'positive-bar' : balance < 0 ? 'negative-bar' : ''} style={{ width: `${largest ? Math.abs(balance) / largest * 100 : 0}%` }} /></span> : null}
          </span>
          {expenses.length ? <span className={`member-balance ${balance > 0 ? 'positive' : balance < 0 ? 'negative' : 'settled'}`}>{balance > 0 ? '+' : balance < 0 ? '−' : ''}{formatInView(balance, view, locale)}</span> : null}
          {!readOnly && onRemoveFriend ? member.id === 'me'
            ? <span className="member-action-placeholder" aria-hidden="true" />
            : <IconButton tone="danger" label={t('removeFriend.label', { name: member.name })} onClick={() => onRemoveFriend(member)}><Trash2 size={16} /></IconButton> : null}
        </div>
      })}</div>
      {inactive.length ? <details className="inactive-members"><summary>{t('members.removedCount', { count: inactive.length })}</summary>
        <p>{t('members.restoreHelp')}</p>
        {inactive.map(member => <div className="member-row" key={member.id}><Avatar member={member} size="sm" /><b>{member.name}</b>
          {!readOnly && onRestoreFriend ? <Button variant="ghost" aria-label={t('members.restoreName', { name: member.name })} onClick={() => onRestoreFriend(member)}>{t('members.restore')}</Button> : null}
        </div>)}
      </details> : null}
    </section>
  )
}

export function GroupDashboard({ group, members, expenses, viewCurrency, onViewCurrencyChange, onRatesChange, ratesClient = exchangeRatesClient, query, activityFeedback, onSwitchActivity, readOnly = false, readOnlyLabel, currentMemberId = 'me', currentUserLabel = 'You', statusLabel, statusShortLabel, onCurrentMemberChange, onCurrencyChange, onShareSummary, onExportData, onShareQr, onShareLive, onCopyShareLink, onUseWithAgent, onEndLive, onAddFriend, onRemoveFriend, onRestoreFriend, onAddExpense, onSettleUp, onEditExpense, onDeleteExpense, onCategoriesChange, onCategorySummaryOpen }: {
  onCategorySummaryOpen?: () => void
  onCategoriesChange?: (change: CategoryChange) => Promise<boolean>
  /** Opens the activity list; only offered where the sidebar is a drawer. */
  onSwitchActivity?: () => void
  group: ActivityGroup
  members: Member[]
  expenses: Expense[]
  /** The currency this person chose to see, on this device. */
  viewCurrency?: CurrencyCode
  onViewCurrencyChange?: (currency: CurrencyCode) => void
  /** Saves new exchange rates and reports whether they were saved. */
  onRatesChange?: (rates: ExchangeRates) => Promise<boolean>
  ratesClient?: RatesClient
  query: string
  activityFeedback: string | null
  readOnly?: boolean
  readOnlyLabel?: string
  currentMemberId?: string | null
  currentUserLabel?: string
  statusLabel?: string
  /** Shown instead of statusLabel on phones, where the header row is narrow. */
  statusShortLabel?: string
  onCurrentMemberChange?: (memberId: string) => void
  onCurrencyChange?: (currency: CurrencyCode) => void
  onShareSummary?: () => void
  onExportData?: () => void
  onShareQr?: () => void
  onShareLive?: () => void
  onCopyShareLink?: () => void
  onUseWithAgent?: () => void
  onEndLive?: () => void
  onAddFriend?: () => void
  onRemoveFriend?: (member: Member) => void
  onRestoreFriend?: (member: Member) => void
  onAddExpense?: () => void
  onSettleUp?: (settlement: Settlement) => void
  onEditExpense?: (expense: Expense) => void
  onDeleteExpense?: (expense: Expense) => void
}) {
  const { locale, t } = useLocalization()
  const [shareMenuOpen, setShareMenuOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [view, setView] = useState<DashboardView>('expenses')
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [manageCategories, setManageCategories] = useState(false)
  const [balancesFocusRequest, setBalancesFocusRequest] = useState(0)
  /** The side the open tab slides in from after a swipe. */
  const [enteredFrom, setEnteredFrom] = useState<'left' | 'right' | null>(null)
  const dashboard = useRef<HTMLElement>(null)
  const tabList = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLElement>(null)
  const balancesTab = useRef<HTMLButtonElement>(null)
  const balancesHeadingId = useId()
  const currency = activityCurrency(group)
  const inUse = currenciesInUse(group, expenses)
  const severalCurrencies = inUse.length > 1
  const amountsView = useMemo(() => currencyView(group, expenses, viewCurrency), [expenses, group, viewCurrency])
  const active = activeActivityMembers(group, members)
  const activeCount = active.length
  const historyMembers = members.map(member => isInactiveMember(group, member.id)
    ? { ...member, name: t('members.inactiveName', { name: member.name }) } : member)
  const inactiveMembers = members.filter(member => isInactiveMember(group, member.id))
  const hasExpenses = expenses.length > 0
  const canShare = Boolean(onShareSummary || onExportData || onShareQr || onShareLive || onCopyShareLink)
  const canManageCategories = !readOnly && Boolean(onCategoriesChange)
  const showPrimaryActions = !readOnly && (canShare || (hasExpenses && Boolean(onAddExpense)))

  useEffect(() => {
    if (balancesFocusRequest) document.getElementById(balancesHeadingId)!.focus()
  }, [balancesFocusRequest, balancesHeadingId])

  const selectView = (next: DashboardView, from: 'left' | 'right' | null = null) => {
    if (next === 'categories' && view !== 'categories') onCategorySummaryOpen?.()
    if (next !== 'categories') setSelectedCategory(null)
    setView(next)
    setEnteredFrom(from)
  }
  // On wide screens balances sit beside the list and the Balances tab is hidden, so the panel is highlighted instead.
  const balancesHaveTab = () => getComputedStyle(balancesTab.current!).display !== 'none'
  const showBalances = () => {
    if (balancesHaveTab()) selectView('balances')
    setBalancesFocusRequest(request => request + 1)
  }

  const claimSwipe = useEffectEvent((direction: DragDirection): Drag | null => {
    if (!window.matchMedia(PAGE_SWIPE_QUERY).matches) return null
    const tabs = balancesHaveTab() ? DASHBOARD_VIEWS : DASHBOARD_VIEWS.filter(id => id !== 'balances')
    // Balances can stay open while a turned phone hides their tab. The expenses show then.
    const current = Math.max(0, tabs.indexOf(view))
    const next = tabs[current - direction]
    if (!next) return null
    const page = (tabs[current] === 'balances' ? rail : panel).current!
    const travel = page.offsetWidth
    page.style.transition = 'none'
    return {
      travel,
      // Styled directly: rendering a long expense list for every finger movement would stutter.
      onMove: distance => {
        page.style.transform = `translateX(${direction * distance / 3}px)`
        page.style.opacity = String(1 - distance / travel * 0.6)
      },
      onEnd: finished => {
        page.style.transform = ''
        page.style.opacity = ''
        page.style.transition = finished ? 'none' : ''
        if (finished) selectView(next, direction === 1 ? 'left' : 'right')
      },
    }
  })
  useEffect(() => trackTouchDrag(dashboard.current!, { axis: 'x', claim: direction => claimSwipe(direction) }), [])

  // The next tab may be much shorter, which would leave someone far down a long list at its end.
  useLayoutEffect(() => {
    if (enteredFrom) tabList.current!.scrollIntoView({ block: 'nearest' })
  }, [enteredFrom, view])

  const settleFromSummary = (viewerSettlements: Settlement[]) => {
    if (viewerSettlements.length === 1 && onSettleUp && !readOnly) onSettleUp(viewerSettlements[0])
    else showBalances()
  }
  const openCategoryManager = () => {
    setOptionsOpen(false)
    setManageCategories(true)
  }

  const tab = (id: DashboardView, label: string) => (
    <button
      ref={id === 'balances' ? balancesTab : undefined}
      type="button"
      role="tab"
      className={`dashboard-tab dashboard-tab--${id}`}
      aria-selected={view === id}
      onClick={() => selectView(id)}
    >{label}</button>
  )

  return (
    <main ref={dashboard} className={`dashboard dashboard--view-${view}${showPrimaryActions ? ' dashboard--with-actions' : ''}${enteredFrom ? ` dashboard--from-${enteredFrom}` : ''}`}>
        <header className="group-welcome">
          <div className="group-title">
            <div className="group-title-row">
              <h1>{group.name}</h1>
              {onSwitchActivity ? <IconButton className="activity-switcher" label={t('dashboard.switchActivity')} onClick={onSwitchActivity}><ChevronDown size={22} /></IconButton> : null}
            </div>
            <div className="group-meta">
              <AvatarStack members={active} className="avatar-stack--wide" />
              <AvatarStack members={active} limit={3} className="avatar-stack--compact" />
              <p>{t(severalCurrencies ? 'nav.memberCount' : 'dashboard.peopleAndCurrency', { count: activeCount, unit: t(activeCount === 1 ? 'common.person' : 'common.people'), currency })}</p>
              {!readOnly && onAddFriend ? <button type="button" className="add-person-chip" aria-label={t('dashboard.addFriend')} onClick={onAddFriend}><Plus size={14} aria-hidden="true" /><span className="add-person-chip-label">{t('dashboard.addPerson')}</span></button> : null}
              {statusLabel ? <span className="read-only-badge live-badge" title={statusLabel}><Radio size={14} aria-hidden="true" /><span className={statusShortLabel ? 'live-badge-full' : undefined}>{statusLabel}</span>{statusShortLabel ? <span className="live-badge-short" aria-hidden="true">{statusShortLabel}</span> : null}</span> : null}
              {readOnly ? <span className="read-only-badge">{readOnlyLabel ?? t('dashboard.readOnly')}</span> : null}
              {onCurrentMemberChange ? <ActivityIdentityControl memberId={currentMemberId} members={historyMembers} onChange={onCurrentMemberChange} /> : null}
            </div>
          </div>
          <div className="group-share">
            <div className="group-actions">
              <IconButton className="activity-options-button" label={t('dashboard.activityOptions')} onClick={() => setOptionsOpen(true)}><Ellipsis size={20} /></IconButton>
              {showPrimaryActions ? (
                <div className="group-primary-actions">
                  {canShare ? <Button className="share-button" onClick={() => setShareMenuOpen(true)}><Share2 size={16} />{t('dashboard.share')}</Button> : null}
                  {hasExpenses && onAddExpense ? <Button variant="primary" onClick={onAddExpense}><Plus size={17} />{t('dashboard.addExpense')}</Button> : null}
                </div>
              ) : null}
            </div>
            {activityFeedback ? <span className="activity-feedback" role="status">{activityFeedback}</span> : null}
          </div>
        </header>
      <div className="dashboard-body">
      <div className="main-column">
        {hasExpenses ? <ActivitySummary expenses={expenses} members={historyMembers} view={amountsView} viewSwitch={severalCurrencies && onViewCurrencyChange ? <ViewCurrencyMenu group={group} inUse={inUse} currency={amountsView.currency} onChange={onViewCurrencyChange} /> : undefined} currentMemberId={currentMemberId} currentUserLabel={currentUserLabel} onSettle={settleFromSummary} /> : null}
        <div ref={tabList} className="dashboard-tabs" role="tablist" aria-label={t('dashboard.viewTabs')}>
          {tab('expenses', t('dashboard.expenses'))}
          {tab('balances', t('dashboard.balancesTab'))}
          {tab('categories', t('dashboard.categoriesTab'))}
        </div>
        <div ref={panel} className="dashboard-panel">
          {view === 'categories' ? <CategorySummary group={group} expenses={expenses} view={amountsView} selected={selectedCategory} onSelect={setSelectedCategory} onManage={canManageCategories ? () => setManageCategories(true) : undefined} /> : null}
          {hasExpenses ? (
            <ExpenseList group={group} hideTitle={view !== 'categories'} currentMemberId={currentMemberId} currentUserLabel={currentUserLabel} expenses={view === 'categories' ? expenses.filter(expense => !isSettlementPayment(expense) && (selectedCategory === null || expenseCategory(group, expense).id === selectedCategory)) : expenses} members={historyMembers} inactiveMembers={inactiveMembers} view={amountsView} inUse={inUse} query={query} readOnly={readOnly} onEditExpense={onEditExpense} onDeleteExpense={onDeleteExpense} />
          ) : view === 'categories' ? null : (
            <section className="activity-empty">
              <span><ReceiptText size={25} /></span>
              <h2>{t('dashboard.emptyTitle')}</h2>
              <p>{t('dashboard.emptyText')}</p>
              {!readOnly && onAddExpense ? <Button variant="primary" onClick={onAddExpense}><Plus size={17} />{t('dashboard.addExpense')}</Button> : null}
            </section>
          )}
        </div>
      </div>
      <aside ref={rail} className="right-rail activity-rail">
        <SettlementDirections key={balancesFocusRequest} highlighted={balancesFocusRequest > 0} members={historyMembers} expenses={expenses} view={amountsView} currentMemberId={currentMemberId} currentUserLabel={currentUserLabel} headingId={balancesHeadingId} onSettleUp={readOnly ? undefined : onSettleUp} />
        <MembersRail group={group} members={members} expenses={expenses} view={amountsView} currentMemberId={currentMemberId} readOnly={readOnly} onAddFriend={onAddFriend} onRemoveFriend={onRemoveFriend} onRestoreFriend={onRestoreFriend} />
      </aside>
      </div>
      {optionsOpen ? (
        <ModalShell eyebrow={group.name} title={t('dashboard.activityOptions')} description={t('dashboard.activityOptionsHelp')} onClose={() => setOptionsOpen(false)} mobilePlacement="center">
          <div className="activity-options">
            <div className="activity-options-field">
              <span>{t(severalCurrencies ? 'group.mainCurrency' : 'group.currency')}</span>
              <ActivityCurrencyControl currency={currency} locale={locale} readOnly={readOnly || severalCurrencies} onChange={onCurrencyChange} />
              {severalCurrencies && !readOnly ? <p>{t('group.mainCurrencyLocked')}</p> : null}
            </div>
            {severalCurrencies ? <ExchangeRatesForm group={group} expenses={expenses} client={ratesClient} onSave={readOnly || !onRatesChange ? undefined : async rates => {
              if (await onRatesChange(rates)) setOptionsOpen(false)
            }} /> : null}
            {canManageCategories ? <Button onClick={openCategoryManager}><Tag size={16} />{t('categories.manage')}</Button> : null}
          </div>
        </ModalShell>
      ) : null}
      {manageCategories && onCategoriesChange ? <CategoryManager group={group} expenses={expenses} onChange={async change => {
        const saved = await onCategoriesChange(change)
        if (saved && change.kind === 'delete' && selectedCategory === change.id) setSelectedCategory(null)
        return saved
      }} onClose={() => setManageCategories(false)} /> : null}
      {shareMenuOpen ? <ShareActivityMenu
        groupName={group.name}
        live={Boolean(onCopyShareLink && !onShareLive)}
        onClose={() => setShareMenuOpen(false)}
        onCollaborateLive={onShareLive}
        onCopyLink={onCopyShareLink}
        onShowQr={onShareQr}
        onUseWithAgent={onUseWithAgent}
        onShareSummary={onShareSummary}
        onExportData={onExportData}
        onEndLive={onEndLive}
      /> : null}
    </main>
  )
}
