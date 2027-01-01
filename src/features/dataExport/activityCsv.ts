import { deviceShare } from '../sharing/deviceShare'
import { categoryLabel, expenseCategory } from '../../domain/categories'
import type { CurrencyCode } from '../../domain/currency'
import { expenseOriginal } from '../../domain/exchange'
import { expensePaidAt, getSettlementRecipientId, isSettlementPayment } from '../../domain/expenses'
import type { ActivityGroup, Expense, ExpenseCategory, Member } from '../../domain/models'
import { translate, type AppLocale, type TranslationKey } from '../../i18n/localization'
import { isStandalonePwa } from '../../pwa/displayMode'

export type CsvExportScope =
  | { type: 'activity' }
  | { type: 'member'; memberId: string }

export type CsvExportRow = {
  recordType: 'expense' | 'settlement'
  paidAt: string
  recordedAt: string
  lastEditedAt: string
  description: string
  category: ExpenseCategory | ''
  expenseTotal: number | ''
  paidBy: string
  person: string
  personShare: number | ''
  personPaid: number | ''
  balanceContribution: number | ''
  settlementFlow: number | ''
  settlementFrom: string
  settlementTo: string
  currency: CurrencyCode
  splitMethod: Expense['splitMethod'] | ''
  expenseId: string
  /** What was typed, when it was in another currency. */
  originalCurrency?: CurrencyCode
  originalAmount?: number
}

export type CsvExportPreview = {
  rowCount: number
  expenseCount: number
  settlementCount: number
  personalShare: number
  personalPaid: number
  settlementFlow: number
}

export type CsvDeliveryResult = 'shared' | 'downloaded' | 'cancelled' | 'failed'

type CsvShareNavigator = {
  canShare?: (data: ShareData) => boolean
  share?: (data: ShareData) => Promise<void>
}

type CsvDeliveryOptions = {
  documentTarget?: Document
  navigatorTarget?: CsvShareNavigator
  standalone?: boolean
}

export const CSV_OBJECT_URL_REVOKE_DELAY_MS = 60_000

const CSV_COLUMNS: ReadonlyArray<[keyof CsvExportRow, TranslationKey]> = [
  ['recordType', 'csvExport.column.recordType'],
  ['paidAt', 'csvExport.column.paidAt'],
  ['recordedAt', 'csvExport.column.recordedAt'],
  ['lastEditedAt', 'csvExport.column.lastEditedAt'],
  ['description', 'csvExport.column.description'],
  ['category', 'csvExport.column.category'],
  ['expenseTotal', 'csvExport.column.expenseTotal'],
  ['paidBy', 'csvExport.column.paidBy'],
  ['person', 'csvExport.column.person'],
  ['personShare', 'csvExport.column.personShare'],
  ['personPaid', 'csvExport.column.personPaid'],
  ['balanceContribution', 'csvExport.column.balanceContribution'],
  ['settlementFlow', 'csvExport.column.settlementFlow'],
  ['settlementFrom', 'csvExport.column.settlementFrom'],
  ['settlementTo', 'csvExport.column.settlementTo'],
  ['currency', 'csvExport.column.currency'],
  ['splitMethod', 'csvExport.column.splitMethod'],
  ['expenseId', 'csvExport.column.expenseId'],
]

/** Only in files with an entry in another currency, so files for one currency stay the same. */
const ORIGINAL_COLUMNS: typeof CSV_COLUMNS = [
  ['originalCurrency', 'csvExport.column.originalCurrency'],
  ['originalAmount', 'csvExport.column.originalAmount'],
]

const RECORD_TYPE_TRANSLATION_KEYS: Record<CsvExportRow['recordType'], TranslationKey> = {
  expense: 'csvExport.recordType.expense',
  settlement: 'csvExport.recordType.settlement',
}

const SPLIT_METHOD_TRANSLATION_KEYS: Record<Expense['splitMethod'], TranslationKey> = {
  equal: 'expense.equally',
  exact: 'expense.exactAmounts',
}

function memberName(memberMap: Map<string, Member>, memberId: string) {
  return memberMap.get(memberId)?.name ?? memberId
}

function expenseRows(
  expense: Expense,
  group: ActivityGroup,
  memberMap: Map<string, Member>,
  currency: CurrencyCode,
  memberId?: string,
): CsvExportRow[] {
  const payerName = memberName(memberMap, expense.payerId)
  const category = expenseCategory(group, expense)
  const participantShares = Object.entries(expense.shares).filter(([, share]) => share > 0)
  if (!participantShares.some(([participantId]) => participantId === expense.payerId)) {
    participantShares.push([expense.payerId, 0])
  }
  return participantShares
    .filter(([participantId]) => !memberId || participantId === memberId)
    .map(([memberId, share]) => {
      const paid = memberId === expense.payerId ? expense.amount : 0
      return {
        recordType: 'expense',
        paidAt: expensePaidAt(expense),
        recordedAt: expense.createdAt,
        lastEditedAt: expense.updatedAt ?? '',
        description: expense.title,
        category,
        expenseTotal: expense.amount,
        paidBy: payerName,
        person: memberName(memberMap, memberId),
        personShare: share,
        personPaid: paid,
        balanceContribution: paid - share,
        settlementFlow: '',
        settlementFrom: '',
        settlementTo: '',
        currency,
        splitMethod: expense.splitMethod,
        expenseId: expense.id,
      }
    })
}

function settlementRows(
  expense: Expense,
  memberMap: Map<string, Member>,
  currency: CurrencyCode,
  memberId?: string,
): CsvExportRow[] {
  const recipientId = getSettlementRecipientId(expense)
  if (!recipientId) return []
  const from = memberName(memberMap, expense.payerId)
  const to = memberName(memberMap, recipientId)
  return [
    { memberId: expense.payerId, person: from, flow: -expense.amount },
    { memberId: recipientId, person: to, flow: expense.amount },
  ].filter(participant => !memberId || participant.memberId === memberId).map(({ person, flow }) => ({
    recordType: 'settlement',
    paidAt: expensePaidAt(expense),
    recordedAt: expense.createdAt,
    lastEditedAt: expense.updatedAt ?? '',
    description: expense.title,
    category: '',
    expenseTotal: '',
    paidBy: from,
    person,
    personShare: '',
    personPaid: '',
    balanceContribution: '',
    settlementFlow: flow,
    settlementFrom: from,
    settlementTo: to,
    currency,
    splitMethod: '',
    expenseId: expense.id,
  }))
}

export function buildCsvExportRows(
  group: ActivityGroup,
  members: Member[],
  expenses: Expense[],
  scope: CsvExportScope,
): CsvExportRow[] {
  const memberMap = new Map(members.map(member => [member.id, member]))
  const selectedMemberId = scope.type === 'member' ? scope.memberId : undefined
  return expenses.flatMap(expense => {
    const rows = isSettlementPayment(expense)
      ? settlementRows(expense, memberMap, group.currency ?? 'USD', selectedMemberId)
      : expenseRows(expense, group, memberMap, group.currency ?? 'USD', selectedMemberId)
    const original = expenseOriginal(group, expense)
    return original ? rows.map(row => ({ ...row, originalCurrency: original.currency, originalAmount: original.amount })) : rows
  })
}

export function csvExportPreview(
  rows: CsvExportRow[],
): CsvExportPreview {
  return {
    rowCount: rows.length,
    expenseCount: new Set(rows.filter(row => row.recordType === 'expense').map(row => row.expenseId)).size,
    settlementCount: new Set(rows.filter(row => row.recordType === 'settlement').map(row => row.expenseId)).size,
    personalShare: rows.reduce((sum, row) => sum + (typeof row.personShare === 'number' ? row.personShare : 0), 0),
    personalPaid: rows.reduce((sum, row) => sum + (typeof row.personPaid === 'number' ? row.personPaid : 0), 0),
    settlementFlow: rows.reduce((sum, row) => sum + (typeof row.settlementFlow === 'number' ? row.settlementFlow : 0), 0),
  }
}

function csvValue(value: string | number) {
  if (typeof value === 'number') return value.toFixed(2)
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function localizedCsvValue(row: CsvExportRow, key: keyof CsvExportRow, locale: AppLocale) {
  if (key === 'category') return csvValue(row.category && categoryLabel(row.category, locale))
  const value = row[key] ?? ''
  if (locale === 'en' || value === '') return csvValue(value)
  if (key === 'recordType') return csvValue(translate(locale, RECORD_TYPE_TRANSLATION_KEYS[row.recordType]))
  if (key === 'splitMethod' && row.splitMethod) return csvValue(translate(locale, SPLIT_METHOD_TRANSLATION_KEYS[row.splitMethod]))
  if (key === 'description' && row.recordType === 'settlement') return csvValue(translate(locale, 'dashboard.settlementPayment'))
  return csvValue(value)
}

export function serializeCsv(rows: CsvExportRow[], locale: AppLocale = 'en') {
  const columns = rows.some(row => row.originalCurrency) ? [...CSV_COLUMNS, ...ORIGINAL_COLUMNS] : CSV_COLUMNS
  const header = columns.map(([, label]) => translate(locale, label)).join(',')
  const body = rows.map(row => columns.map(([key]) => localizedCsvValue(row, key, locale)).join(','))
  return `\uFEFF${[header, ...body].join('\r\n')}`
}

function filenamePart(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '') || 'activity'
}

export function csvExportFilename(groupName: string, memberNameValue: string | null, date = new Date()) {
  const scope = memberNameValue ? `-${filenamePart(memberNameValue)}` : '-all'
  return `tally-${filenamePart(groupName)}${scope}-${date.toISOString().slice(0, 10)}.csv`
}

function csvFile(csv: string, filename: string) {
  return new File([csv], filename, { type: 'text/csv' })
}

export function canNativeShareCsv(
  navigatorTarget: CsvShareNavigator = navigator,
  standalone = isStandalonePwa(),
) {
  if (deviceShare) return true
  if (!standalone || typeof navigatorTarget.share !== 'function' || typeof navigatorTarget.canShare !== 'function') return false
  try {
    return navigatorTarget.canShare({ files: [csvFile('', 'tally-export.csv')] })
  } catch {
    return false
  }
}

export function downloadCsv(csv: string, filename: string, documentTarget: Document = document) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = documentTarget.createElement('a')
  anchor.href = url
  anchor.download = filename
  // iOS may preview a blob instead of honoring `download`. Keep that preview
  // outside the standalone PWA so closing it always returns to the app.
  anchor.target = '_blank'
  anchor.rel = 'noopener'
  documentTarget.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), CSV_OBJECT_URL_REVOKE_DELAY_MS)
}

export async function deliverCsv(
  csv: string,
  filename: string,
  options: CsvDeliveryOptions = {},
): Promise<CsvDeliveryResult> {
  if (deviceShare) return deviceShare.file(csvFile(csv, filename))
  const navigatorTarget = options.navigatorTarget ?? navigator
  const standalone = options.standalone ?? isStandalonePwa()

  if (standalone && typeof navigatorTarget.share === 'function' && typeof navigatorTarget.canShare === 'function') {
    try {
      const shareData = { files: [csvFile(csv, filename)] }
      if (navigatorTarget.canShare(shareData)) {
        await navigatorTarget.share(shareData)
        return 'shared'
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // A safe new-context download remains available if native sharing fails.
    }
  }

  try {
    downloadCsv(csv, filename, options.documentTarget)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}
