import { z } from 'zod'
import { activityCurrency, SUPPORTED_CURRENCIES } from '../../domain/currency'
import { CATEGORY_COLORS, DEFAULT_CATEGORIES, MAX_CATEGORIES } from '../../domain/categories'
import type { ActivityGroup, Expense, Member } from '../../domain/models'
import {
  MAX_ACTIVITY_AMOUNT,
  MAX_ACTIVITY_EXPENSES,
  MAX_ACTIVITY_FRIENDS,
  MAX_ACTIVITY_SNAPSHOT_BYTES,
  MAX_EXCHANGE_RATE,
} from './sharedActivityLimits'

export {
  MAX_ACTIVITY_AMOUNT,
  MAX_ACTIVITY_EXPENSES,
  MAX_ACTIVITY_FRIENDS,
  MAX_ACTIVITY_SNAPSHOT_BYTES,
} from './sharedActivityLimits'

const memberIdSchema = z.string().min(1).max(120)
const memberSchema = z.object({
  id: memberIdSchema,
  name: z.string().min(1).max(120),
  initials: z.string().min(1).max(12),
  color: z.string().min(1).max(32),
}).passthrough()
const amountSchema = z.number().min(0).max(MAX_ACTIVITY_AMOUNT)
const activityTimestampSchema = z.iso.datetime({ offset: true }).max(120)
// The database checks the same rules in private.is_valid_activity_currencies.
const exchangeRatesSchema = z.object({
  base: z.enum(SUPPORTED_CURRENCIES),
  setAt: activityTimestampSchema,
  values: z.partialRecord(z.enum(SUPPORTED_CURRENCIES), z.number().positive().max(MAX_EXCHANGE_RATE)),
}).passthrough().refine(rates => rates.values[rates.base] === undefined, 'The main currency has no rate of its own')
const originalAmountSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  amount: amountSchema.positive(),
  shares: z.record(memberIdSchema, amountSchema).optional(),
  savedAt: activityTimestampSchema,
}).passthrough().refine(original => !original.shares
  || Math.abs(Object.values(original.shares).reduce((total, share) => total + share, 0) - original.amount) < 0.005, 'Typed shares must equal the typed amount')
const groupSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  emoji: z.string().min(1).max(16),
  memberIds: z.array(memberIdSchema).min(1).max(MAX_ACTIVITY_FRIENDS + 1),
  inactiveMemberIds: z.array(memberIdSchema).max(MAX_ACTIVITY_FRIENDS).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  categories: z.array(z.object({
    id: z.string().min(1).max(120),
    name: z.string().trim().min(1).max(32).refine(name => !['general', '通用'].includes(name.toLowerCase())),
    color: z.enum(CATEGORY_COLORS),
  })).max(MAX_CATEGORIES).optional(),
  rates: exchangeRatesSchema.optional(),
}).passthrough()
const expenseSchema = z.object({
  id: z.string().min(1).max(120),
  groupId: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  amount: amountSchema,
  payerId: memberIdSchema,
  splitMethod: z.enum(['equal', 'exact']),
  shares: z.record(memberIdSchema, amountSchema),
  createdAt: activityTimestampSchema,
  updatedAt: activityTimestampSchema.optional(),
  paidAt: activityTimestampSchema.optional(),
  kind: z.enum(['expense', 'settlement']).optional(),
  categoryId: z.string().min(1).max(120).nullable().optional(),
  original: originalAmountSchema.optional(),
}).passthrough().superRefine((expense, context) => {
  const recipients = Object.entries(expense.shares)
  const shareTotal = recipients.reduce((total, [, amount]) => total + amount, 0)
  if (recipients.length === 0 || Math.abs(shareTotal - expense.amount) >= 0.005) {
    context.addIssue({ code: 'custom', message: 'Expense shares must equal the expense amount' })
  }
  if (expense.kind !== 'settlement') return
  if (expense.amount <= 0
    || expense.splitMethod !== 'exact'
    || recipients.length !== 1
    || recipients[0][0] === expense.payerId
    || Math.abs(recipients[0][1] - expense.amount) >= 0.005) {
    context.addIssue({ code: 'custom', message: 'Invalid settlement payment' })
  }
})

const activityDataShape = {
  group: groupSchema,
  friends: z.array(memberSchema).max(MAX_ACTIVITY_FRIENDS),
  expenses: z.array(expenseSchema).max(MAX_ACTIVITY_EXPENSES),
}

/** What was typed must be convertible, unless an older version of Tally edited the expense and left it behind. */
function hasUsableOriginal(group: z.infer<typeof groupSchema>, expense: z.infer<typeof expenseSchema>) {
  const { original } = expense
  if (!original || original.savedAt !== (expense.updatedAt ?? expense.createdAt)) return true
  const main = activityCurrency(group)
  return original.currency !== main && group.rates?.base === main && group.rates.values[original.currency] !== undefined
}

function validateActivityReferences(
  activity: z.infer<z.ZodObject<typeof activityDataShape>>,
  context: z.RefinementCtx,
) {
  const allMemberIds = ['me', ...activity.friends.map(friend => friend.id)]
  const memberIds = new Set(allMemberIds)
  const groupMemberIds = new Set(activity.group.memberIds)
  const expenseIds = new Set(activity.expenses.map(expense => expense.id))
  const inactiveIds = activity.group.inactiveMemberIds ?? []
  const categories = activity.group.categories ?? DEFAULT_CATEGORIES
  const categoryIds = new Set(categories.map(category => category.id))
  const categoryNames = new Set(categories.map(category => category.name.toLowerCase()))
  const valid = memberIds.size === allMemberIds.length
    && categoryIds.size === categories.length
    && categoryNames.size === categories.length
    && groupMemberIds.size === activity.group.memberIds.length
    && expenseIds.size === activity.expenses.length
    && groupMemberIds.size === memberIds.size
    && allMemberIds.every(memberId => groupMemberIds.has(memberId))
    && new Set(inactiveIds).size === inactiveIds.length
    && inactiveIds.every(id => id !== 'me' && groupMemberIds.has(id))
    && activity.expenses.every(expense => expense.groupId === activity.group.id
      && (expense.categoryId == null || (expense.kind !== 'settlement' && categoryIds.has(expense.categoryId)))
      && groupMemberIds.has(expense.payerId)
      && Object.keys(expense.shares).every(memberId => groupMemberIds.has(memberId))
      && Object.keys(expense.original?.shares ?? {}).every(memberId => groupMemberIds.has(memberId))
      && hasUsableOriginal(activity.group, expense))
  if (!valid) context.addIssue({ code: 'custom', message: 'Invalid activity references' })
}

export const sharedActivitySchema = z.object({
  version: z.literal(2),
  sender: memberSchema.extend({ id: z.literal('me') }),
  ...activityDataShape,
}).passthrough().superRefine((activity, context) => {
  validateActivityReferences(activity, context)
  if (new TextEncoder().encode(JSON.stringify(activity)).byteLength > MAX_ACTIVITY_SNAPSHOT_BYTES) {
    context.addIssue({ code: 'custom', message: 'Activity snapshot is too large' })
  }
})

export type SharedActivity = {
  version: 2
  sender: Member
  group: ActivityGroup
  friends: Member[]
  expenses: Expense[]
}
