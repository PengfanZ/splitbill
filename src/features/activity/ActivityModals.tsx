import { useId, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, ChevronRight, CircleDollarSign, Mic, Pencil, ReceiptText, Sparkles, Trash2, Users } from 'lucide-react'
import { expenseEntryMembers, isInactiveMember } from '../../domain/memberRemoval'
import { Avatar } from '../../components/AppShell'
import { ModalShell } from '../../components/Dialog'
import { Button } from '../../components/Button'
import { selectInputContents } from '../../components/inputInteractions'
import { SelectMenu, type SelectMenuOption } from '../../components/SelectMenu'
import { activityCurrency, currencyLabel, currencySymbol, defaultCurrencyForLocale, SUPPORTED_CURRENCIES, type CurrencyCode } from '../../domain/currency'
import { amountText, convertTypedExpense, currenciesInUse, expenseOriginal, formatEntered, lastUsedCurrency, settlementFillAmount, settlementMainAmount, withOriginal } from '../../domain/exchange'
import { createExactShares, createExpenseTimestamp, createSettlementPayment, equalSharesForSave, equalSplitIsUneven, expensePaidAt, money } from '../../domain/expenses'
import { fromPaymentTimeInput, toPaymentTimeInput } from '../../domain/paymentTimeInput'
import { makeId, mergeMemberNames } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member, Settlement, SplitMethod } from '../../domain/models'
import { debtInView } from '../../domain/viewAmounts'
import { useLocalization } from '../../i18n/LocalizationContext'
import { AiExpenseComposer } from '../aiExpense/AiExpenseComposer'
import { AiExpenseBatchReview } from '../aiExpense/AiExpenseBatchReview'
import { VoiceExpenseComposer } from '../aiExpense/VoiceExpenseComposer'
import type { AiExpenseClient } from '../aiExpense/aiExpenseApi'
import type { AiExpenseReadyDraft } from '../aiExpense/aiExpenseContract'
import { createAiDraftFromValues, createExpenseFromAiDraft } from '../aiExpense/aiExpenseDrafts'
import { EntryCurrencyMenu, EntryRateLine } from '../exchangeRates/EntryCurrencyControls'
import { checkEntry } from '../exchangeRates/entryCheck'
import { exchangeRatesClient, type RatesClient } from '../exchangeRates/ratesApi'
import { useEntryCurrency } from '../exchangeRates/useEntryCurrency'
import { MAX_ACTIVITY_AMOUNT } from '../sharing/sharedActivity'
import { ReceiptSplitFlow } from '../receiptSplit/ReceiptSplitFlow'
import type { ReceiptClient } from '../receiptSplit/receiptApi'
import { ActivityIdentityControl } from './ActivityIdentityControl'
import { FriendNameInput } from './FriendNameInput'
import { CategoryControl } from '../categories/CategoryControl'
import { CategoryManager } from '../categories/CategoryManager'
import { activityCategories, suggestCategoryId, type CategoryChange } from '../../domain/categories'

export function CreateGroupModal({ onClose, onCurrencySelect, onSave }: {
  onClose: () => void
  onCurrencySelect?: (currency: CurrencyCode) => void
  onSave: (name: string, friendNames: string[], currency: CurrencyCode) => void
}) {
  const [name, setName] = useState('')
  const [friendDraft, setFriendDraft] = useState('')
  const [friendNames, setFriendNames] = useState<string[]>([])
  const { locale, t } = useLocalization()
  const [currency, setCurrency] = useState<CurrencyCode>(() => defaultCurrencyForLocale(locale))
  const currencyOptions: ReadonlyArray<SelectMenuOption<CurrencyCode>> = SUPPORTED_CURRENCIES.map(code => ({
    value: code,
    label: currencyLabel(code, locale),
    detail: `${code} · ${currencySymbol(code, locale)}`,
    leading: currencySymbol(code, locale),
  }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    onSave(name.trim(), mergeMemberNames(friendNames, friendDraft), currency)
  }

  const selectCurrency = (nextCurrency: CurrencyCode) => {
    if (nextCurrency === currency) return
    setCurrency(nextCurrency)
    onCurrencySelect?.(nextCurrency)
  }

  return (
    <ModalShell eyebrow={t('group.newEyebrow')} title={t('group.newTitle')} onClose={onClose} mobilePlacement="center">
      <form onSubmit={submit}>
        <label>{t('group.name')}<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder={t('group.namePlaceholder')} required /></label>
        <label>{t('group.currency')} <small>{t('group.currencyHelp')}</small><SelectMenu value={currency} options={currencyOptions} onChange={selectCurrency} ariaLabel={t('group.chooseCurrency', { currency: currencyLabel(currency, locale) })} menuLabel={t('group.currencyMenu')} /></label>
        <FriendNameInput fieldContext="group" draft={friendDraft} names={friendNames} onDraftChange={setFriendDraft} onNamesChange={setFriendNames} />
        <div className="split-note"><Users size={18} /><span>{t('group.included')}</span></div>
        <div className="modal-actions"><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" type="submit">{t('group.create')}</Button></div>
      </form>
    </ModalShell>
  )
}

export function AddFriendModal({ existingExpenseCount, hasRemovedFriends = false, onClose, onSave, saving = false }: { existingExpenseCount: number; hasRemovedFriends?: boolean; onClose: () => void; onSave: (names: string[]) => void; saving?: boolean }) {
  const [draft, setDraft] = useState('')
  const [names, setNames] = useState<string[]>([])
  const { t } = useLocalization()
  const pendingNames = mergeMemberNames(names, draft)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!pendingNames.length) return
    onSave(pendingNames)
  }

  return (
    <ModalShell eyebrow={t('friend.eyebrow')} title={t('friend.title')} onClose={onClose} mobilePlacement="center">
      <form onSubmit={submit}>
        <FriendNameInput draft={draft} names={names} onDraftChange={setDraft} onNamesChange={setNames} />
        {hasRemovedFriends ? <p className="field-help">{t('members.restoreInstead')}</p> : null}
        {existingExpenseCount ? <div className="split-note future-note"><Users size={18} /><span><b>{t('friend.futureOnly')}</b><small>{t(existingExpenseCount === 1 ? 'friend.existingOne' : 'friend.existingMany', { count: existingExpenseCount })}</small></span></div> : null}
        <div className="modal-actions"><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" type="submit" disabled={saving || !pendingNames.length}>{t('friend.add')}</Button></div>
      </form>
    </ModalShell>
  )
}

/** The "Paid on" field: `paidAt` is set only once someone changes the time it opened with. */
function usePaymentTimeField(initial: string) {
  const [opened] = useState(() => toPaymentTimeInput(initial))
  const [value, setValue] = useState(opened)
  const picked = fromPaymentTimeInput(value)
  // An old expense with an unreadable time opens empty, and may be saved that way.
  const unchanged = value === opened
  return { value, setValue, required: opened !== '', valid: unchanged ? opened === '' || picked !== null : picked !== null, paidAt: unchanged || picked === null ? undefined : picked }
}

function PaymentTimeField({ field }: { field: ReturnType<typeof usePaymentTimeField> }) {
  const { t } = useLocalization()
  return <>
    <label>{t('expense.paidOn')}<input type="datetime-local" value={field.value} onChange={event => field.setValue(event.target.value)} required={field.required} /></label>
    {field.valid ? null : <small className="split-error" role="alert">{t('expense.paidOnInvalid')}</small>}
  </>
}

export function SettleUpModal({ group, settlement, members = [], expenses = [], initialCurrency = activityCurrency(group), ratesClient = exchangeRatesClient, onClose, onSave, saving = false }: {
  group: ActivityGroup
  settlement: Settlement
  members?: Member[]
  expenses?: Expense[]
  /** The currency the payment starts in. */
  initialCurrency?: CurrencyCode
  ratesClient?: RatesClient
  onClose: () => void
  /** `rates` are the activity's new exchange rates, when this payment adds or changes any. */
  onSave: (payment: Expense, settlement: Settlement, rates?: ExchangeRates) => void
  saving?: boolean
}) {
  const { locale, t } = useLocalization()
  const amountId = useId()
  const currency = activityCurrency(group)
  const entry = useEntryCurrency({ group, initial: initialCurrency, client: ratesClient })
  const foreign = entry.currency !== currency
  // Null fills in the whole debt, in whatever currency is chosen, until someone types an amount.
  const [typedAmount, setTypedAmount] = useState<string | null>(null)
  const paymentTime = usePaymentTimeField(createExpenseTimestamp())

  // A rate changed here also changes what other entries in that currency come to, and so the debt.
  const newRates = entry.ratesToSave('')
  const changesDebt = newRates && expenses.some(expense => expenseOriginal(group, expense)?.currency === entry.currency)
  const { owed, shown } = debtInView({ group, expenses }, members, settlement, { main: currency, currency: entry.currency, rate: entry.rate ?? 1 }, changesDebt ? newRates : undefined)
  const fullAmount = entry.rate === null || !owed ? null : foreign ? settlementFillAmount(shown, entry.currency) : owed
  const fullText = fullAmount === null ? undefined : foreign ? amountText(fullAmount, entry.currency) : fullAmount.toFixed(2)
  const amount = typedAmount ?? fullText ?? ''
  const numericAmount = Number(amount) || 0
  const check = checkEntry(entry, numericAmount, group, expenses)
  const paid = foreign
    ? fullAmount === null ? null : settlementMainAmount(numericAmount, fullAmount, owed, entry.rate!)
    : numericAmount
  const tooMuch = fullAmount !== null && Math.round(numericAmount * 100) > Math.round(fullAmount * 100)
  const amountValid = paid !== null && Math.round(paid * 100) > 0 && !tooMuch && check.problem === null
  const valid = amountValid && paymentTime.valid
  const left = paid === null ? owed : Math.round((owed - paid) * 100) / 100

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) return
    const createdAt = createExpenseTimestamp()
    const payment = createSettlementPayment(group.id, { ...settlement, amount: owed }, paid, makeId('settlement'), createdAt, paymentTime.paidAt)
    const rates = entry.ratesToSave(createdAt)
    onSave(foreign ? withOriginal(payment, entry.currency, numericAmount) : payment, settlement, ...(rates ? [rates] : []))
  }

  return (
    <ModalShell eyebrow={group.name} title={t('settlement.title')} onClose={onClose} mobilePlacement="center">
      <form onSubmit={submit}>
        <div className="settlement-parties" aria-label={t('settlement.parties', { from: settlement.from.name, to: settlement.to.name })}>
          <span><Avatar member={settlement.from} /><b>{settlement.from.name}</b><small>{t('settlement.pays')}</small></span>
          <ArrowRight size={20} />
          <span><Avatar member={settlement.to} /><b>{settlement.to.name}</b><small>{t('settlement.receives')}</small></span>
        </div>
        <div className="modal-amount-field"><label htmlFor={amountId}>{t('settlement.amount')} {foreign ? null : <small>{t('settlement.suggestedAmount', { amount: money(settlement.amount, currency, locale) })}</small>}</label><span className="modal-amount"><EntryCurrencyMenu entry={entry} inUse={currenciesInUse(group, expenses)} /><input id={amountId} autoFocus aria-label={t('settlement.amount')} value={amount} onChange={event => setTypedAmount(event.target.value)} onFocus={selectInputContents} type="number" inputMode="decimal" min="0.01" max={fullText} step="0.01" required /></span></div>
        {foreign ? <>
          <EntryRateLine entry={entry} check={{ ...check, mainAmount: paid }} />
          {!owed ? <small className="split-error" role="alert">{t('settlement.nothingOwed')}</small>
            : fullAmount === null ? null
              : tooMuch ? <small className="split-error" role="alert">{t('settlement.tooMuch', { amount: formatEntered(fullAmount, entry.currency, locale) })}</small>
                : <div className={`settlement-status${left ? '' : ' settlement-status--full'}`}>
                  <span role="status"><b>{left ? t('settlement.left', { amount: money(left, currency, locale) }) : t('settlement.settles')}</b><small>{t('settlement.fullAmount', { amount: money(owed, currency, locale) })}</small></span>
                  {left ? <Button onClick={() => setTypedAmount(null)}>{t('settlement.payInFull')}</Button> : null}
                </div>}
        </> : amountValid ? null : <small className="split-error" role="alert">{t('settlement.invalid', { minimum: money(0.01, currency, locale), amount: money(settlement.amount, currency, locale) })}</small>}
        <PaymentTimeField field={paymentTime} />
        {foreign ? null : <div className="split-note settlement-note"><CircleDollarSign size={18} /><span>{t('settlement.note')}</span></div>}
        <div className="modal-actions"><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" type="submit" disabled={!valid || saving}>{t('settlement.record')}</Button></div>
      </form>
    </ModalShell>
  )
}

export type ExpenseInputTab = 'manual' | 'ai-text' | 'ai-voice' | 'receipt'
/** Whether a new expense kept the category suggested from its description. */
export type CategorySuggestionOutcome = 'kept' | 'changed'

type ExpenseEntryMode = ExpenseInputTab | 'ai-batch'

export function ExpenseModal({ group, members: allMembers, expense, activityExpenses = [], aiExpenseClient = null, receiptClient = null, ratesClient = exchangeRatesClient, currentMemberId = 'me', onCurrentMemberChange, onEntryTabSelect, onReceiptConfirmed, onClose, onSave, onSaveMany, onCategoriesChange, onCategorySelect, onDelete, saving = false }: {
  onDelete?: () => void
  onCategorySelect?: () => void
  activityExpenses?: Expense[]
  onCategoriesChange?: (change: CategoryChange) => Promise<boolean>
  group: ActivityGroup
  members: Member[]
  expense?: Expense
  aiExpenseClient?: Pick<AiExpenseClient, 'parseBatch'> | null
  receiptClient?: Pick<ReceiptClient, 'parse'> | null
  ratesClient?: RatesClient
  currentMemberId?: string | null
  onCurrentMemberChange?: (memberId: string) => void
  onEntryTabSelect?: (tab: ExpenseInputTab) => void
  onReceiptConfirmed?: () => void
  onClose: () => void
  /** `rates` are the activity's new exchange rates, when saving this expense adds or changes any. */
  onSave: (expense: Expense, categorySuggestion?: CategorySuggestionOutcome, rates?: ExchangeRates) => void
  onSaveMany?: (expenses: Expense[], rates?: ExchangeRates) => void
  saving?: boolean
}) {
  const { locale, t } = useLocalization()
  const currency = activityCurrency(group)
  const amountId = useId()
  const [original] = useState(() => expense ? expenseOriginal(group, expense) : null)
  const entry = useEntryCurrency({
    group,
    initial: expense ? original?.currency ?? currency : lastUsedCurrency(group, activityExpenses),
    client: ratesClient,
  })
  const inUse = currenciesInUse(group, activityExpenses)
  const foreign = entry.currency !== currency
  const formatTyped = (value: number) => foreign ? formatEntered(Math.abs(value), entry.currency, locale) : money(value, currency, locale)
  const [title, setTitle] = useState(expense?.title ?? '')
  // Fixed when the form opens: the equal split picks who pays any extra cents from this ID, so the preview matches what is saved.
  const [expenseId] = useState(() => expense?.id ?? makeId('expense'))
  const [categoryId, setCategoryId] = useState<string | null>(expense?.categoryId ?? null)
  // Until someone picks a category, a new expense follows the category suggested by its description.
  const [categoryChosen, setCategoryChosen] = useState(Boolean(expense))
  const [overriddenSuggestion, setOverriddenSuggestion] = useState<string | null>(null)
  const [managingCategories, setManagingCategories] = useState(false)
  const [editingBatchIndex, setEditingBatchIndex] = useState<number | null>(null)
  const suggestedCategoryId = categoryChosen || editingBatchIndex !== null ? null : suggestCategoryId(title, activityCategories(group))
  const selectedCategoryId = categoryChosen ? categoryId : suggestedCategoryId
  const categoryValid = selectedCategoryId === null || activityCategories(group).some(category => category.id === selectedCategoryId)
  const members = useMemo(() => expenseEntryMembers(group, allMembers, expense), [group, allMembers, expense])
  const displayName = (member: Member) => isInactiveMember(group, member.id) ? t('members.inactiveName', { name: member.name }) : member.name
  const [amount, setAmount] = useState(expense ? (original?.amount ?? expense.amount).toString() : '')
  const paymentTime = usePaymentTimeField(expense ? expensePaidAt(expense) : createExpenseTimestamp())
  // Batch drafts have no Paid on field, so a value left empty on the manual tab must not block them.
  const paidOnValid = paymentTime.valid || editingBatchIndex !== null
  const [payerId, setPayerId] = useState(expense?.payerId ?? (members.some(member => member.id === currentMemberId) ? currentMemberId! : members[0]?.id ?? 'me'))
  const [method, setMethod] = useState<SplitMethod>(expense?.splitMethod ?? 'equal')
  // New expenses start with a one-line summary of who paid and how it splits; edits and AI drafts show every detail.
  const [splitExpanded, setSplitExpanded] = useState(Boolean(expense))
  const aiAvailable = Boolean(aiExpenseClient && !expense)
  const receiptAvailable = Boolean(receiptClient && !expense)
  const assistedEntryAvailable = aiAvailable || receiptAvailable
  const aiIdentityReady = Boolean(currentMemberId && members.some(member => member.id === currentMemberId))
  const [entryMode, setEntryMode] = useState<ExpenseEntryMode>('manual')
  const [aiDraftApplied, setAiDraftApplied] = useState(false)
  const [aiBatchDrafts, setAiBatchDrafts] = useState<AiExpenseReadyDraft[]>([])
  // One ID per batch draft, fixed when the drafts arrive, so editing a draft previews the shares it saves with.
  const [aiBatchIds, setAiBatchIds] = useState<string[]>([])
  const payerOptions: ReadonlyArray<SelectMenuOption<string>> = members.map(member => ({
    value: member.id,
    label: displayName(member),
    leading: <Avatar member={member} size="sm" />,
  }))
  const methodOptions: ReadonlyArray<SelectMenuOption<SplitMethod>> = [
    { value: 'equal', label: t('expense.equally') },
    { value: 'exact', label: t('expense.exactAmounts') },
  ]
  const [equalParticipantIds, setEqualParticipantIds] = useState<string[]>(() => {
    if (expense?.splitMethod !== 'equal') return members.map(member => member.id)
    const savedParticipantIds = new Set(Object.keys(expense.shares))
    return members.filter(member => savedParticipantIds.has(member.id)).map(member => member.id)
  })
  const [exactShares, setExactShares] = useState<Record<string, string>>(() => expense?.splitMethod === 'exact'
    ? Object.fromEntries(members.map(member => [member.id, (original?.shares ?? expense.shares)[member.id]?.toString() ?? '']))
    : {})
  const numericAmount = Number(amount) || 0
  const equalParticipants = members.filter(member => equalParticipantIds.includes(member.id))
  const exactTotal = members.reduce((sum, member) => sum + (Number(exactShares[member.id]) || 0), 0)
  const remaining = numericAmount - exactTotal
  const exactValid = Math.abs(remaining) < 0.005
  const knownPayer = members.some(member => member.id === payerId)
  const knownParticipants = method !== 'equal' || equalParticipantIds.every(id => members.some(member => member.id === id))
  const membersValid = knownPayer && knownParticipants
  const batchMembersValid = aiBatchDrafts.every(draft => members.some(member => member.id === draft.payerId)
    && draft.participantIds.every(id => members.some(member => member.id === id)))
  const splitValid = membersValid && (method === 'equal' ? equalParticipants.length > 0 : exactValid)
  const showSplitDetails = splitExpanded || !membersValid
  const payerMember = members.find(member => member.id === payerId)
  const viewer = members.find(member => member.id === currentMemberId)
  const splitSummary = t('expense.equalSummary', { count: equalParticipants.length, unit: t(equalParticipants.length === 1 ? 'common.person' : 'common.people') })
  const entryCheck = checkEntry(entry, numericAmount, group, activityExpenses.filter(item => item.id !== expense?.id))
  // In another currency the leftover cent comes from converting, so the note would explain a difference nobody typed.
  const unevenSplit = !foreign && method === 'equal' && membersValid && equalSplitIsUneven(equalParticipants.length, numericAmount)
  const perPerson = (amount: number) => equalParticipants.length ? amount / equalParticipants.length : 0
  // Another currency also shows its value in the main one, once there is a rate.
  const convertedEach = foreign && entryCheck.mainAmount !== null ? ` · ${money(perPerson(entryCheck.mainAmount), currency, locale)}` : ''
  const splitEach = `${t('expense.eachAmount', { amount: formatTyped(perPerson(numericAmount)) })}${convertedEach}`

  const typedShares = (typedAmount: number, id: string) => method === 'equal'
    ? equalSharesForSave(expense, equalParticipants, typedAmount, id)
    : createExactShares(members, exactShares)
  /** An expense as typed, turned into the main currency when it was typed in another one. */
  const toStoredExpense = (typed: Expense) => foreign && entry.rate !== null ? convertTypedExpense(typed, entry.currency, entry.rate, expense) : typed
  // Every draft of a batch has the same currency and rate, so the first one that can't be saved holds up all of them.
  const batchChecks = aiBatchDrafts.map(draft => checkEntry(entry, draft.amountCents / 100, group, activityExpenses))
  const batchProblem = batchChecks.find(check => check.problem)?.problem ?? null
  const batchCheck = {
    mainAmount: entry.rate === null ? null : batchChecks.reduce((sum, check) => sum + check.mainAmount!, 0),
    affected: entryCheck.affected,
    problem: batchProblem,
  }
  const previewId = editingBatchIndex === null ? expenseId : aiBatchIds[editingBatchIndex]
  const previewAmount = foreign && method === 'exact' ? exactTotal : numericAmount
  const preview = toStoredExpense({ id: previewId, groupId: group.id, title, amount: previewAmount, payerId, splitMethod: method, shares: typedShares(previewAmount, previewId), createdAt: '' })
  // What this expense means for the person entering it, before they save.
  const viewerNet = viewer && numericAmount > 0 && membersValid && entryCheck.problem === null
    ? Math.round(((payerId === viewer.id ? preview.amount : 0) - (preview.shares[viewer.id] ?? 0)) * 100) / 100
    : 0

  const toggleEqualParticipant = (memberId: string) => {
    setEqualParticipantIds(current => current.includes(memberId)
      ? current.filter(id => id !== memberId)
      : [...current, memberId])
  }

  const selectEntryTab = (tab: ExpenseInputTab) => {
    if (tab === entryMode) return
    onEntryTabSelect?.(tab)
    setEntryMode(tab)
  }

  const loadAiDraft = (draft: AiExpenseReadyDraft) => {
    const exactSharesById = new Map(draft.exactSharesCents.map(share => [share.memberId, share.amountCents]))
    setTitle(draft.title)
    setAmount(String(draft.amountCents / 100))
    setPayerId(draft.payerId)
    setMethod(draft.splitMethod)
    setEqualParticipantIds(draft.participantIds)
    setExactShares(Object.fromEntries(members.map(member => {
      const cents = exactSharesById.get(member.id)
      return [member.id, cents ? String(cents / 100) : '']
    })))
    setAiDraftApplied(true)
    setSplitExpanded(true)
    setEntryMode('manual')
  }

  const applyAiDrafts = (drafts: AiExpenseReadyDraft[]) => {
    if (drafts.length === 1) {
      loadAiDraft(drafts[0])
      return
    }
    setAiBatchDrafts(drafts)
    setAiBatchIds(drafts.map(() => makeId('expense')))
    setEditingBatchIndex(null)
    setEntryMode('ai-batch')
  }

  const editBatchDraft = (index: number) => {
    const draft = aiBatchDrafts[index]
    setEditingBatchIndex(index)
    loadAiDraft(draft)
  }

  const removeBatchDraft = (index: number) => {
    const nextDrafts = aiBatchDrafts.filter((_, draftIndex) => draftIndex !== index)
    setAiBatchDrafts(nextDrafts)
    setAiBatchIds(ids => ids.filter((_, draftIndex) => draftIndex !== index))
    if (nextDrafts.length === 0) setEntryMode('ai-text')
  }

  /** Passes rates only when there are some, so saving in the main currency calls onSave as before. */
  const saveOne = (saved: Expense, rates?: ExchangeRates) => rates ? onSave(saved, undefined, rates) : onSave(saved)

  const saveAiBatch = () => {
    const savedAt = createExpenseTimestamp()
    const expenses = aiBatchDrafts.map((draft, index) => toStoredExpense(createExpenseFromAiDraft(group.id, draft, members, aiBatchIds[index], savedAt)))
    const rates = entry.ratesToSave(savedAt)
    if (onSaveMany) onSaveMany(expenses, ...(rates ? [rates] : []))
    else expenses.forEach(item => saveOne(item, rates))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || numericAmount <= 0 || !splitValid || !categoryValid || !paidOnValid || entryCheck.problem) return
    if (editingBatchIndex !== null) {
      const draft = createAiDraftFromValues({
        amount: numericAmount,
        equalParticipantIds,
        exactShares,
        members,
        method,
        payerId,
        title,
      })
      setAiBatchDrafts(current => current.map((item, index) => index === editingBatchIndex ? draft : item))
      setEditingBatchIndex(null)
      setEntryMode('ai-batch')
      return
    }
    const savedAt = createExpenseTimestamp()
    const categorySuggestion: CategorySuggestionOutcome | undefined = !categoryChosen
      ? suggestedCategoryId ? 'kept' : undefined
      : overriddenSuggestion ? overriddenSuggestion === categoryId ? 'kept' : 'changed' : undefined
    const saved = toStoredExpense({
      id: expenseId,
      groupId: group.id,
      title: title.trim(),
      amount: numericAmount,
      payerId,
      splitMethod: method,
      shares: typedShares(numericAmount, expenseId),
      createdAt: expense?.createdAt ?? savedAt,
      ...(expense ? { updatedAt: savedAt } : {}),
      ...(paymentTime.paidAt ?? expense?.paidAt ? { paidAt: paymentTime.paidAt ?? expense?.paidAt } : {}),
      ...(selectedCategoryId !== null || expense?.categoryId !== undefined ? { categoryId: selectedCategoryId } : {}),
    })
    const rates = entry.ratesToSave(savedAt)
    if (rates) onSave(saved, categorySuggestion, rates)
    else if (categorySuggestion) onSave(saved, categorySuggestion)
    else onSave(saved)
  }

  if (managingCategories && onCategoriesChange) return <CategoryManager group={group} expenses={activityExpenses} onChange={onCategoriesChange} onClose={() => setManagingCategories(false)} />
  return (
    <ModalShell eyebrow={group.name} title={t(entryMode === 'receipt' ? 'receipt.title' : expense ? 'expense.editTitle' : 'expense.addTitle')} onClose={onClose} size={entryMode === 'receipt' ? 'wide' : 'standard'}>
      {group.inactiveMemberIds?.length ? <div className="split-note membership-note" role="status"><Users size={18} /><span>{t(expense ? 'members.editExpenseNote' : 'members.newExpenseNote')}</span></div> : null}
      {!membersValid || !batchMembersValid ? <div className="membership-change-warning" role="alert"><p>{t('members.changed')}</p>
        {entryMode === 'manual' ? <Button onClick={() => {
          if (!knownPayer) setPayerId(members[0]?.id ?? 'me')
          setEqualParticipantIds(ids => ids.filter(id => members.some(member => member.id === id)))
        }}>{t('members.reviewActive')}</Button> : <p>{t('members.reviewDrafts')}</p>}
      </div> : null}
      {assistedEntryAvailable && aiBatchDrafts.length === 0 ? (
        <div className={`expense-entry-tabs expense-entry-tabs--${1 + (aiAvailable ? 2 : 0) + (receiptAvailable ? 1 : 0)}`} role="tablist" aria-label={t('expense.entryMethod')}>
          <button type="button" role="tab" aria-selected={entryMode === 'manual'} className={entryMode === 'manual' ? 'active' : ''} onClick={() => selectEntryTab('manual')}><Pencil size={15} />{t('expense.manualTab')}</button>
          {aiAvailable ? <button type="button" role="tab" aria-selected={entryMode === 'ai-text'} className={entryMode === 'ai-text' ? 'active' : ''} onClick={() => selectEntryTab('ai-text')}><Sparkles size={15} />{t('expense.aiTab')}</button> : null}
          {aiAvailable ? <button type="button" role="tab" aria-selected={entryMode === 'ai-voice'} className={entryMode === 'ai-voice' ? 'active' : ''} onClick={() => selectEntryTab('ai-voice')}><Mic size={15} />{t('expense.voiceTab')}</button> : null}
          {receiptAvailable ? <button type="button" role="tab" aria-selected={entryMode === 'receipt'} className={entryMode === 'receipt' ? 'active' : ''} onClick={() => selectEntryTab('receipt')}><ReceiptText size={15} />{t('expense.receiptTab')}</button> : null}
        </div>
      ) : null}
      {aiAvailable && (entryMode === 'ai-text' || entryMode === 'ai-voice') ? (
        <div className="ai-identity-control-row">
          {onCurrentMemberChange ? <ActivityIdentityControl memberId={currentMemberId} members={members} onChange={onCurrentMemberChange} variant="field" /> : null}
          {aiIdentityReady ? <EntryCurrencyMenu entry={entry} inUse={inUse} /> : null}
        </div>
      ) : null}
      {receiptAvailable && entryMode === 'receipt' && receiptClient ? (
        <ReceiptSplitFlow
          client={receiptClient}
          group={group}
          members={members}
          onBackToManual={() => setEntryMode('manual')}
          onConfirmed={onReceiptConfirmed}
          onSave={saveOne}
          activityExpenses={activityExpenses}
          initialCurrency={entry.currency}
          ratesClient={ratesClient}
          saving={saving}
        />
      ) : aiAvailable && (entryMode === 'ai-text' || entryMode === 'ai-voice') && !aiIdentityReady ? (
        <div className="split-note ai-identity-required" role="status"><Sparkles size={18} /><span>{t('activityIdentity.required')}</span></div>
      ) : aiAvailable && entryMode === 'ai-text' && aiExpenseClient && currentMemberId ? (
        <AiExpenseComposer
          client={aiExpenseClient}
          currency={entry.currency}
          members={members}
          viewerMemberId={currentMemberId}
          onClose={onClose}
          onDrafts={applyAiDrafts}
        />
      ) : aiAvailable && entryMode === 'ai-voice' && aiExpenseClient && currentMemberId ? (
        <VoiceExpenseComposer
          client={aiExpenseClient}
          currency={entry.currency}
          members={members}
          viewerMemberId={currentMemberId}
          onClose={onClose}
          onDrafts={applyAiDrafts}
        />
      ) : entryMode === 'ai-batch' ? (
        <AiExpenseBatchReview
          currency={currency}
          drafts={aiBatchDrafts}
          formatAmount={formatTyped}
          members={allMembers.map(member => ({ ...member, name: displayName(member) }))}
          onCancel={onClose}
          onEdit={editBatchDraft}
          onRemove={removeBatchDraft}
          onSave={saveAiBatch}
          saving={saving || !batchMembersValid || batchProblem !== null}
        >
          <EntryRateLine entry={entry} check={batchCheck} />
        </AiExpenseBatchReview>
      ) : entryMode === 'manual' ? <form className="expense-form" onSubmit={submit}>
        {aiDraftApplied ? <div className="split-note ai-draft-note" role="status"><Sparkles size={18} /><span><b>{t(editingBatchIndex === null ? 'expense.aiDraftReady' : 'expense.batchEditing', editingBatchIndex === null ? undefined : { current: editingBatchIndex + 1, total: aiBatchDrafts.length })}</b><small>{t(editingBatchIndex === null ? 'expense.aiDraftReview' : 'expense.batchEditingHelp')}</small></span></div> : null}
        <div className="modal-amount-field"><label htmlFor={amountId}>{t('expense.amount')}</label><span className="modal-amount modal-amount--hero"><EntryCurrencyMenu entry={entry} inUse={inUse} fixed={editingBatchIndex !== null} /><input id={amountId} autoFocus value={amount} onChange={event => setAmount(event.target.value)} onFocus={selectInputContents} type="number" inputMode="decimal" min="0.01" max={MAX_ACTIVITY_AMOUNT} step="0.01" placeholder="0.00" required /></span></div>
        <EntryRateLine entry={entry} check={entryCheck} />
        <label>{t('expense.description')}<input value={title} onChange={event => setTitle(event.target.value)} placeholder={t('expense.descriptionPlaceholder')} maxLength={200} required /></label>
        {editingBatchIndex === null ? <label>{t('categories.label')}<CategoryControl group={group} value={selectedCategoryId} onChange={id => {
          if (!categoryChosen) setOverriddenSuggestion(suggestedCategoryId)
          setCategoryChosen(true)
          setCategoryId(id)
          if (id !== selectedCategoryId) onCategorySelect?.()
        }} onManage={onCategoriesChange ? () => setManagingCategories(true) : undefined} />{suggestedCategoryId ? <small className="category-suggestion-note">{t('categories.suggested')}</small> : null}</label> : null}
        {editingBatchIndex === null ? <PaymentTimeField field={paymentTime} /> : null}
        {!categoryValid ? <div role="alert" className="split-note"><span>{t('categories.changed')}</span><Button onClick={() => { setCategoryChosen(true); setCategoryId(null) }}>{t('categories.useGeneral')}</Button></div> : null}
        {showSplitDetails ? <>
        <div className="form-grid">
          <label>{t('expense.paidBy')}<SelectMenu value={payerId} options={payerOptions} onChange={setPayerId} ariaLabel={t('expense.paidBy')} menuLabel={t('expense.paidBy')} /></label>
          <label>{t('expense.splitMethod')}<SelectMenu value={method} options={methodOptions} onChange={setMethod} ariaLabel={t('expense.splitMethod')} menuLabel={t('expense.splitMethod')} /></label>
        </div>
        {method === 'equal' ? (
          <div className="equal-splits">
            <div className="equal-heading"><span>{t('expense.splitBetween')}</span><b>{t('expense.selectedCount', { selected: equalParticipants.length, total: members.length })}</b></div>
            <div className="equal-member-list">
              {members.map(member => (
                <label className="equal-member" key={member.id}>
                  <span><Avatar member={member} size="sm" />{displayName(member)}</span>
                  <input
                    aria-label={t('expense.includeMember', { name: member.name })}
                    type="checkbox"
                    checked={equalParticipantIds.includes(member.id)}
                    onChange={() => toggleEqualParticipant(member.id)}
                  />
                </label>
              ))}
            </div>
            <div className="split-preview">
              <span><Users size={18} />{t('expense.eachShare')}</span>
              <strong>{formatTyped(perPerson(numericAmount))}{convertedEach}</strong>
            </div>
            {equalParticipants.length ? null : <small className="split-error" role="alert">{t('expense.selectOne')}</small>}
          </div>
        ) : (
          <div className="exact-splits">
            <div className="exact-heading"><span>{t('expense.enterShares')}</span><b className={exactValid ? 'positive' : remaining < 0 ? 'negative' : ''}>{t(remaining >= 0 ? 'expense.left' : 'expense.over', { amount: formatTyped(remaining) })}</b></div>
            {members.map(member => <label className="share-row" key={member.id}><span><Avatar member={member} size="sm" />{displayName(member)}{foreign && entryCheck.mainAmount !== null && preview.shares[member.id] ? <small>{money(preview.shares[member.id], currency, locale)}</small> : null}</span><span className="share-input"><i>{currencySymbol(entry.currency, locale)}</i><input aria-label={t('expense.memberShare', { name: member.name })} type="number" inputMode="decimal" min="0" max={MAX_ACTIVITY_AMOUNT} step="0.01" value={exactShares[member.id] ?? ''} onChange={event => setExactShares(current => ({ ...current, [member.id]: event.target.value }))} onFocus={selectInputContents} placeholder="0.00" /></span></label>)}
          </div>
        )}
        </> : (
          <div className="split-summary">
            <button type="button" className="split-summary-row" aria-expanded="false" aria-label={`${t('expense.paidBy')} ${displayName(payerMember!)}`} onClick={() => setSplitExpanded(true)}>
              <span className="split-summary-label">{t('expense.paidBy')}</span>
              <span className="split-summary-payer" aria-hidden="true"><Avatar member={payerMember!} size="sm" /></span>
              <span className="split-summary-copy"><b>{displayName(payerMember!)}</b></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="split-summary-row" aria-expanded="false" aria-label={`${t('expense.splitLabel')} ${splitSummary}, ${splitEach}`} onClick={() => setSplitExpanded(true)}>
              <span className="split-summary-label">{t('expense.splitLabel')}</span>
              <span className="split-summary-copy">
                <b>{splitSummary}</b>
                <small>{splitEach}</small>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {unevenSplit ? <small className="split-rounding-note">{t('expense.unevenSplitNote', { amount: money(0.01, currency, locale) })}</small> : null}
        {viewerNet && viewer ? (
          <div className={`expense-your-share expense-your-share--${viewerNet > 0 ? 'lent' : 'owe'}`}>
            <Avatar member={viewer} size="sm" />
            <span>{t('expense.yourShare')}</span>
            <b>{viewerNet > 0
              ? t('expense.youLentAmount', { amount: money(viewerNet, currency, locale) })
              : t('expense.youOwePayer', { payer: displayName(payerMember!), amount: money(viewerNet, currency, locale) })}</b>
          </div>
        ) : null}
        {expense ? <div className="split-note edit-note"><Pencil size={17} /><span>{method === 'equal' ? t('expense.editEqualNote') : t('expense.editExactNote', { count: members.length })}</span></div> : null}
        <div className="modal-actions">{expense && onDelete ? <Button variant="ghost" className="expense-delete-action" onClick={onDelete}><Trash2 size={16} />{t('expense.delete')}</Button> : null}<Button className={editingBatchIndex === null ? 'modal-cancel' : undefined} onClick={editingBatchIndex === null ? onClose : () => { setEditingBatchIndex(null); setEntryMode('ai-batch') }}>{t(editingBatchIndex === null ? 'common.cancel' : 'expense.batchBack')}</Button><Button variant="primary" type="submit" disabled={!splitValid || !categoryValid || !paidOnValid || Boolean(entryCheck.problem) || saving}>{t(editingBatchIndex === null ? (expense ? 'expense.saveChanges' : 'expense.save') : 'expense.batchUpdate')}</Button></div>
      </form> : null}
    </ModalShell>
  )
}
