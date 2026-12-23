import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CurrencyCode } from '../../domain/currency'
import { applyExchangeRates, convertTypedExpense } from '../../domain/exchange'
import { createEqualShares } from '../../domain/expenses'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { AppLocale } from '../../i18n/localization'
import type { RatesClient } from '../exchangeRates/ratesApi'
import { ExpenseModal } from './ActivityModals'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const leo: Member = { id: 'leo', name: 'Leo', initials: 'L', color: '#cba' }
const ken: Member = { id: 'ken', name: 'Ken', initials: 'K', color: '#bac' }
const members = [CURRENT_USER, maya, leo, ken]
const plain: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: members.map(member => member.id), currency: 'USD' }
const setAt = '2026-12-20T00:00:00.000Z'
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, EUR: 0.93472, KRW: 1337.48 } }
const trip: ActivityGroup = { ...plain, rates: { base: 'USD', setAt, values: { JPY: 161.74, EUR: 0.93472 } } }

const yen = (overrides: Partial<Expense> = {}, currency: CurrencyCode = 'JPY', rate = 161.74): Expense => convertTypedExpense({
  id: 'ramen', groupId: 'trip', title: 'Ramen dinner', amount: 7600, payerId: 'me', splitMethod: 'equal',
  shares: { me: 0, maya: 0, leo: 0, ken: 0 }, createdAt: '2026-12-21T10:00:00.000Z', ...overrides,
}, currency, rate)
const online = (): RatesClient & { latest: ReturnType<typeof vi.fn> } => ({ latest: vi.fn().mockResolvedValue(latest) })
const offline = () => ({ latest: vi.fn().mockRejectedValue(new Error('offline')) })

type Props = Partial<Parameters<typeof ExpenseModal>[0]>
function setup(props: Props = {}, locale: AppLocale = 'en') {
  const onSave = vi.fn()
  const ratesClient = online()
  const ui = (changes: Props = {}) => (
    <LocalizationProvider initialLocale={locale}>
      <ExpenseModal group={plain} members={members} ratesClient={ratesClient} onSave={onSave} onClose={vi.fn()} {...props} {...changes} />
    </LocalizationProvider>
  )
  const view = render(ui())
  return {
    user: userEvent.setup(),
    onSave,
    ratesClient,
    update: (changes: Props) => view.rerender(ui(changes)),
    saved: () => ({ expense: onSave.mock.calls[0][0] as Expense, rates: onSave.mock.calls[0][2] as ExchangeRates | undefined }),
  }
}

const currencyButton = () => screen.getByRole('button', { name: /^Currency, / })
const rateField = () => screen.getByLabelText(/Rate for this activity/)
const cents = (expense: Expense) => Object.values(expense.shares).reduce((sum, share) => sum + Math.round(share * 100), 0)

async function pickCurrency(user: UserEvent, name: string) {
  await user.click(currencyButton())
  await user.click(screen.getByRole('option', { name }))
}

async function fill(user: UserEvent, amount: string, title = 'Taxi') {
  await user.type(screen.getByLabelText('Amount'), amount)
  await user.type(screen.getByLabelText('Description'), title)
}

describe('adding an expense in another currency', () => {
  it('converts an equal split at the latest rate and saves the rates with it', async () => {
    const { user, ratesClient, saved } = setup()
    expect(currencyButton()).toHaveAccessibleName('Currency, USD. Change currency')
    expect(ratesClient.latest).not.toHaveBeenCalled()
    await fill(user, '4800')
    await pickCurrency(user, 'Japanese yen')

    expect(await screen.findByText('= $29.68')).toBeVisible()
    expect(screen.getByText('1 USD = 161.74 JPY')).toBeVisible()
    expect(currencyButton()).toHaveTextContent('¥JPY')
    expect(screen.getByText('¥1,200 each · $7.42')).toBeVisible()
    expect(screen.getByText('you lent $22.26')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    const { expense, rates } = saved()
    expect(expense).toMatchObject({ amount: 29.68, splitMethod: 'equal', original: { currency: 'JPY', amount: 4800, savedAt: expense.createdAt } })
    expect(expense.shares).toEqual(createEqualShares(members, 29.68, expense.id))
    expect(expense.original).not.toHaveProperty('shares')
    expect(rates).toEqual({ base: 'USD', setAt: expense.createdAt, values: latest.values })
  })

  it('takes exact shares in the currency they were paid in', async () => {
    const { user, saved } = setup({ group: trip })
    await fill(user, '7600')
    await pickCurrency(user, 'Japanese yen')
    await user.click(screen.getByRole('button', { name: /^Split / }))
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    await user.type(screen.getByLabelText('Maya share'), '5600')
    expect(screen.getByText('¥2,000 left')).toBeVisible()
    expect(screen.getByText('$34.62')).toBeVisible()
    await user.type(screen.getByLabelText('Leo share'), '2000')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    const { expense, rates } = saved()
    expect(expense).toMatchObject({ amount: 46.99, shares: { me: 0, maya: 34.62, leo: 12.37, ken: 0 }, original: { amount: 7600, shares: { maya: 5600, leo: 2000 } } })
    expect(cents(expense)).toBe(4699)
    expect(rates).toBeUndefined()
  })

  it('shows what each person pays in both currencies when the split is open', async () => {
    const { user } = setup({ group: trip })
    await fill(user, '4800')
    await pickCurrency(user, 'Japanese yen')
    await user.click(screen.getByRole('button', { name: /^Split / }))
    expect(screen.getByText('¥1,200 · $7.42')).toBeVisible()
  })

  it('saves a plain expense and no rates after going back to the main currency', async () => {
    const { user, onSave, ratesClient } = setup()
    await fill(user, '30', 'Something')
    await pickCurrency(user, 'Japanese yen')
    await screen.findByText('1 USD = 161.74 JPY')
    await pickCurrency(user, 'US dollar')
    expect(screen.queryByText('1 USD = 161.74 JPY')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))

    expect(ratesClient.latest).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ amount: 30 }))
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('original')
  })

  it('starts in the currency of the expense added last and lists used currencies first', async () => {
    const { user, ratesClient } = setup({ group: trip, activityExpenses: [yen(), yen({ id: 'museum', createdAt: '2026-12-20T00:00:00.000Z' }, 'EUR', 0.93472)] })
    expect(currencyButton()).toHaveAccessibleName('Currency, JPY. Change currency')
    await user.click(currencyButton())
    expect(within(screen.getByRole('group', { name: 'Used in this activity' })).getAllByRole('option').map(option => option.getAttribute('aria-label'))).toEqual(['US dollar', 'Euro', 'Japanese yen'])
    expect(within(screen.getByRole('group', { name: 'More currencies' })).getAllByRole('option')).toHaveLength(12)
    expect(ratesClient.latest).not.toHaveBeenCalled()
  })

  it('keeps a category suggestion beside the rates', async () => {
    const { user, onSave } = setup()
    await fill(user, '4800', 'Groceries')
    await pickCurrency(user, 'Japanese yen')
    await screen.findByText('= $29.68')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(onSave).toHaveBeenCalledWith(expect.anything(), 'kept', expect.objectContaining({ base: 'USD' }))
  })

  it('works in Chinese', async () => {
    const { user } = setup({}, 'zh-CN')
    await user.type(screen.getByLabelText('金额'), '4800')
    await user.click(screen.getByRole('button', { name: '货币：美元。更改货币' }))
    expect(screen.getByRole('group', { name: '本活动用过的货币' })).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: '日元' }))
    expect(await screen.findByText('= $29.68')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /修改汇率/ }))
    expect(screen.getByText('本活动中所有日元金额都使用此汇率。')).toBeVisible()
    expect(screen.getByRole('button', { name: '使用今日汇率' })).toBeVisible()
  })
})

describe('editing an expense in another currency', () => {
  it('opens with what was typed and changes no money when saved as it is', async () => {
    const equal = yen()
    const { user, saved } = setup({ group: trip, expense: equal, activityExpenses: [equal] })
    expect(screen.getByLabelText('Amount')).toHaveValue(7600)
    expect(currencyButton()).toHaveTextContent('¥JPY')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    const { expense, rates } = saved()
    expect(expense).toMatchObject({ amount: equal.amount, shares: equal.shares, original: { currency: 'JPY', amount: 7600, savedAt: expense.updatedAt } })
    expect(rates).toBeUndefined()
  })

  it('opens exact shares as they were typed', () => {
    setup({ group: trip, expense: yen({ splitMethod: 'exact', shares: { me: 0, maya: 5600, leo: 2000, ken: 0 } }) })
    expect(screen.getByLabelText('Maya share')).toHaveValue(5600)
    expect(screen.getByLabelText('Leo share')).toHaveValue(2000)
    expect(screen.getByLabelText('Ken share')).toHaveValue(null)
  })

  it('becomes a main-currency expense when its currency is switched back', async () => {
    const { user, saved } = setup({ group: trip, expense: yen() })
    await pickCurrency(user, 'US dollar')
    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '50')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(saved().expense.amount).toBe(50)
    expect(saved().expense).not.toHaveProperty('original')
  })

  it('opens in the main currency after an older version of Tally changed the amount', () => {
    setup({ group: trip, expense: { ...yen(), amount: 50, updatedAt: '2026-12-22T09:00:00.000Z' } })
    expect(screen.getByLabelText('Amount')).toHaveValue(50)
    expect(currencyButton()).toHaveAccessibleName('Currency, USD. Change currency')
  })

  it('uses the rate the activity has when saving, not the one from when the form opened', async () => {
    const { user, update, saved } = setup({ group: trip, expense: yen() })
    const changed = { ...trip, rates: { base: 'USD' as const, setAt, values: { JPY: 152 } } }
    update({ group: changed })
    expect(screen.getByText('= $50.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(saved().expense.amount).toBe(50)
    expect(saved().rates).toBeUndefined()
  })
})

describe('changing the rate in the form', () => {
  it('saves a typed rate and says how many other entries change', async () => {
    const others = [yen({ id: 'train' }), yen({ id: 'taxi' }), yen({ id: 'museum' }, 'EUR', 0.93472)]
    const edited = yen()
    const { user, saved } = setup({ group: trip, expense: edited, activityExpenses: [edited, ...others] })
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    expect(rateField()).toHaveValue(161.74)
    expect(screen.getByText('Used for all JPY amounts in this activity. Changing it also updates 2 other entries.')).toBeVisible()
    await user.clear(rateField())
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await user.type(rateField(), '152')
    expect(screen.getByText('= $50.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /Done/ }))
    expect(screen.queryByLabelText(/Rate for this activity/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const { expense, rates } = saved()
    expect(expense.amount).toBe(50)
    expect(rates).toEqual({ base: 'USD', setAt: expense.updatedAt, values: { JPY: 152, EUR: 0.93472 } })
    expect(applyExchangeRates({ group: trip, expenses: others }, rates!).expenses.map(item => item.amount)).toEqual([50, 50, others[2].amount])
  })

  it('keeps writing the rate the way round it was opened', async () => {
    const { user, saved } = setup({ group: trip, activityExpenses: [yen({ id: 'museum' }, 'EUR', 0.93472)] })
    await fill(user, '18.50')
    expect(screen.getByText('1 EUR = 1.06984 USD')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    expect(screen.getByText(/Changing it also updates 1 other entry\./)).toBeVisible()
    await user.clear(rateField())
    await user.type(rateField(), '0.5')
    expect(screen.getByText('= $9.25')).toBeVisible()
    expect(rateField().closest('label')).toHaveTextContent('1 EUR =USD')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(saved().rates!.values.EUR).toBe(2)
  })

  it('goes back to the last usable rate when an unusable one is left in the field', async () => {
    const { user } = setup({ group: trip, activityExpenses: [yen()] })
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await user.clear(rateField())
    await user.type(rateField(), '0')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a rate greater than 0.')
    await user.click(screen.getByRole('button', { name: /Done/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('1 USD = 161.74 JPY')).toBeVisible()
  })

  it('fetches today’s rate only when asked', async () => {
    const old = { ...trip, rates: { base: 'USD' as const, setAt, values: { JPY: 150 } } }
    const { user, ratesClient } = setup({ group: old, activityExpenses: [yen({}, 'JPY', 150)] })
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await user.clear(rateField())
    await user.type(rateField(), '140')
    expect(ratesClient.latest).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Use today’s rate' }))
    await waitFor(() => expect(rateField()).toHaveValue(161.74))
    expect(ratesClient.latest).toHaveBeenCalledExactlyOnceWith('USD')
  })

  it('says so when today’s rate cannot be fetched, and keeps the current one', async () => {
    const { user } = setup({ group: trip, activityExpenses: [yen()], ratesClient: offline() })
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await user.click(screen.getByRole('button', { name: 'Use today’s rate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t get today’s rate. This rate stays as it is.')
    expect(rateField()).toHaveValue(161.74)
  })

  it('refuses a mistyped rate that makes an amount too large to save', async () => {
    const { user, onSave } = setup({ group: trip, activityExpenses: [yen()] })
    await fill(user, '4800')
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await user.clear(rateField())
    await user.type(rateField(), '0.0000001')
    expect(screen.getByRole('alert')).toHaveTextContent('With this rate, an amount is too large to save. Check the rate.')
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeDisabled()
    await user.type(screen.getByLabelText('Description'), '{Enter}')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('refuses an amount worth less than a cent', async () => {
    const { user } = setup({ group: { ...trip, rates: { ...trip.rates!, values: { KRW: 1337.48 } } }, activityExpenses: [yen({}, 'KRW', 1337.48)] })
    await user.type(screen.getByLabelText('Amount'), '5')
    expect(screen.getByRole('alert')).toHaveTextContent('This comes to less than $0.01. Enter a larger amount.')
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeDisabled()
  })
})

describe('without a rate', () => {
  it('asks for one, keeps the field while typing, and saves it', async () => {
    const { user, saved } = setup({ ratesClient: offline() })
    await fill(user, '4800')
    await pickCurrency(user, 'Japanese yen')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t get the exchange rate')
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeDisabled()
    await user.type(rateField(), '160')
    expect(rateField()).toHaveValue(160)
    expect(screen.getByText('= $30.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(saved().expense.amount).toBe(30)
    expect(saved().rates!.values).toEqual({ JPY: 160 })
  })

  it('shows no main-currency shares until there is a rate', async () => {
    setup({ group: { ...trip, rates: undefined }, ratesClient: offline() })
    const user = userEvent.setup()
    await fill(user, '4800')
    await pickCurrency(user, 'Japanese yen')
    await user.click(screen.getByRole('button', { name: /^Split/ }))
    await user.click(screen.getByRole('button', { name: 'Split method' }))
    await user.click(screen.getByRole('option', { name: 'Exact amounts' }))
    await user.type(screen.getByLabelText('Maya share'), '4800')
    expect(await screen.findByText('Couldn’t get the exchange rate')).toBeVisible()
    expect(screen.queryByText('$4,800.00')).not.toBeInTheDocument()
    await user.type(rateField(), '160')
    expect(screen.getAllByText('$30.00').length).toBeGreaterThan(0)
  })

  it('can try again', async () => {
    const ratesClient = { latest: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(latest) }
    const { user } = setup({ ratesClient })
    await fill(user, '4800')
    await pickCurrency(user, 'Japanese yen')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('= $29.68')).toBeVisible()
  })

  it('says it is getting the rate, and can still save in the main currency', async () => {
    const { user, onSave } = setup({ ratesClient: { latest: vi.fn().mockReturnValue(new Promise(() => {})) } })
    await fill(user, '30')
    await pickCurrency(user, 'Japanese yen')
    expect(screen.getByRole('status')).toHaveTextContent('Getting today’s rate…')
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeDisabled()
    await pickCurrency(user, 'US dollar')
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(onSave).toHaveBeenCalledOnce()
  })
})
