export type Member = {
  id: string
  name: string
  initials: string
  color: string
}

/** One rate per currency, shared by everyone in the activity. */
export type ExchangeRates = {
  /** The main currency these rates are for. */
  base: import('./currency').CurrencyCode
  /** When they were last fetched or edited. */
  setAt: string
  /** How much of each currency one unit of the main currency buys. */
  values: Partial<Record<import('./currency').CurrencyCode, number>>
}

/** What was typed for an expense in another currency. */
export type OriginalAmount = {
  currency: import('./currency').CurrencyCode
  amount: number
  /** Exact splits only, in `currency`. */
  shares?: Record<string, number>
  /** The expense's edit time when this was written. A later edit time means this is out of date. */
  savedAt: string
}

export type ActivityGroup = {
  id: string
  name: string
  emoji: string
  memberIds: string[]
  /** Activity-scoped inactive memberships. IDs and historical references are retained. */
  inactiveMemberIds?: string[]
  currency?: import('./currency').CurrencyCode
  categories?: ExpenseCategory[]
  /** Set the first time an expense or payment uses another currency. */
  rates?: ExchangeRates
}

export type ExpenseCategory = { id: string; name: string; color: string }

export type SplitMethod = 'equal' | 'exact'
export type ExpenseKind = 'expense' | 'settlement'

export type Expense = {
  id: string
  groupId: string
  title: string
  amount: number
  payerId: string
  splitMethod: SplitMethod
  shares: Record<string, number>
  createdAt: string
  updatedAt?: string
  /** When it was paid. Missing means the same as createdAt. */
  paidAt?: string
  kind?: ExpenseKind
  /** Missing/null means General, including for legacy expenses. */
  categoryId?: string | null
  /** Set when it was entered in another currency. `amount` and `shares` are always in the activity's main currency. */
  original?: OriginalAmount
}

export type PersistedState = {
  groups: ActivityGroup[]
  friends: Member[]
  expenses: Expense[]
  selectedGroupId: string | null
}

export type Settlement = {
  from: Member
  to: Member
  amount: number
}
