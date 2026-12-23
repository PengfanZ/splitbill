import type { ExchangeRates, PersistedState, Expense, Member } from '../../domain/models'
import type { CurrencyCode } from '../../domain/currency'
import { applyExchangeRates, changeMainCurrency } from '../../domain/exchange'
import { ACTIVITY_EMOJIS, FRIEND_COLORS, initialsFor, makeId } from '../../domain/members'
import { hasEligibleExpenseMembers, removeActivityFriend, restoreActivityFriend } from '../../domain/memberRemoval'

export function createActivityFriends(names: string[], colorOffset: number): Member[] {
  return names.map((name, index) => ({
    id: makeId('friend'),
    name,
    initials: initialsFor(name),
    color: FRIEND_COLORS[(colorOffset + index) % FRIEND_COLORS.length],
  }))
}

export function createLocalActivity(state: PersistedState, name: string, friendNames: string[], currency: CurrencyCode = 'USD'): PersistedState {
  const friends = createActivityFriends(friendNames, state.friends.length)
  const group = {
    id: makeId('group'),
    name,
    emoji: ACTIVITY_EMOJIS[state.groups.length % ACTIVITY_EMOJIS.length],
    memberIds: ['me', ...friends.map(friend => friend.id)],
    currency,
  }

  return {
    ...state,
    groups: [...state.groups, group],
    friends: [...state.friends, ...friends],
    selectedGroupId: group.id,
  }
}

export function updateLocalActivityCurrency(state: PersistedState, groupId: string, currency: CurrencyCode): PersistedState {
  if (!state.groups.some(group => group.id === groupId)) return state
  return {
    ...state,
    groups: state.groups.map(group => group.id === groupId ? changeMainCurrency(group, currency) : group),
  }
}

/** Sets the activity's rates and recalculates what was entered in each currency whose rate changed. */
export function applyLocalExchangeRates(state: PersistedState, groupId: string, rates: ExchangeRates): PersistedState {
  const group = state.groups.find(item => item.id === groupId)
  if (!group) return state
  const updated = applyExchangeRates({ group, expenses: state.expenses.filter(expense => expense.groupId === groupId) }, rates)
  const expenses = new Map(updated.expenses.map(expense => [expense.id, expense]))
  return {
    ...state,
    groups: state.groups.map(item => item.id === groupId ? updated.group : item),
    expenses: state.expenses.map(expense => expense.groupId === groupId ? expenses.get(expense.id)! : expense),
  }
}

export function addLocalFriends(state: PersistedState, groupId: string, names: string[]): PersistedState {
  if (!state.groups.some(group => group.id === groupId)) return state
  const friends = createActivityFriends(names, state.friends.length)
  return {
    ...state,
    friends: [...state.friends, ...friends],
    groups: state.groups.map(group => group.id === groupId
      ? { ...group, memberIds: [...group.memberIds, ...friends.map(friend => friend.id)] }
      : group),
  }
}

export function addLocalExpense(state: PersistedState, expense: Expense): PersistedState {
  const group = state.groups.find(item => item.id === expense.groupId)
  if (!group || !hasEligibleExpenseMembers(group, expense)) return state
  return { ...state, expenses: [expense, ...state.expenses] }
}

export function removeLocalFriend(state: PersistedState, groupId: string, memberId: string, restore = false): PersistedState {
  const group = state.groups.find(item => item.id === groupId)
  if (!group) return state
  const removed = (restore ? restoreActivityFriend : removeActivityFriend)({ group, friends: state.friends, expenses: state.expenses }, memberId)
  if (!removed) return state
  const groups = state.groups.map(item => item.id === groupId ? removed.group : item)
  return { ...state, groups }
}

export function addLocalExpenses(state: PersistedState, expenses: Expense[]): PersistedState {
  if (expenses.length === 0) return state
  if (expenses.some(expense => {
    const group = state.groups.find(item => item.id === expense.groupId)
    return !group || !hasEligibleExpenseMembers(group, expense)
  })) return state
  return { ...state, expenses: [...expenses, ...state.expenses] }
}

export function updateLocalExpense(state: PersistedState, expense: Expense): PersistedState {
  const group = state.groups.find(item => item.id === expense.groupId)
  const previous = state.expenses.find(item => item.id === expense.id)
  if (!group || !previous || !hasEligibleExpenseMembers(group, expense, previous)) return state
  return {
    ...state,
    expenses: state.expenses.map(item => item.id === expense.id ? expense : item),
  }
}

export function deleteLocalExpense(state: PersistedState, expenseId: string): PersistedState {
  return { ...state, expenses: state.expenses.filter(expense => expense.id !== expenseId) }
}

export function deleteLocalActivity(state: PersistedState, groupId: string): PersistedState {
  const selectedGroup = state.groups.find(group => group.id === state.selectedGroupId) ?? state.groups[0] ?? null
  const groups = state.groups.filter(group => group.id !== groupId)
  const remainingMemberIds = new Set(groups.flatMap(group => group.memberIds))
  return {
    ...state,
    groups,
    friends: state.friends.filter(friend => remainingMemberIds.has(friend.id)),
    expenses: state.expenses.filter(expense => expense.groupId !== groupId),
    selectedGroupId: selectedGroup?.id === groupId ? groups[0]?.id ?? null : state.selectedGroupId,
  }
}
