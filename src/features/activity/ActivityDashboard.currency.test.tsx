import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CurrencyCode } from '../../domain/currency'
import { convertTypedExpense } from '../../domain/exchange'
import { createSettlementPayment } from '../../domain/expenses'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { AppLocale } from '../../i18n/localization'
import { GroupDashboard } from './ActivityDashboard'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const leo: Member = { id: 'leo', name: 'Leo', initials: 'L', color: '#cba' }
const members = [CURRENT_USER, maya, leo]
const rates: ExchangeRates = { base: 'USD', setAt: '2026-12-20T12:00:00.000Z', values: { JPY: 160, EUR: 0.9, CNY: 7 } }
const trip: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya', 'leo'], currency: 'USD', rates }

const hotel: Expense = { id: 'hotel', groupId: 'trip', title: 'Hotel', amount: 480, payerId: 'leo', splitMethod: 'equal', shares: { me: 160, maya: 160, leo: 160 }, createdAt: '2026-12-20T12:00:00.000Z' }
const entered = (id: string, title: string, amount: number, currency: CurrencyCode, payerId = 'me'): Expense => convertTypedExpense({
  id, groupId: 'trip', title, amount, payerId, splitMethod: 'equal', shares: { me: 0, maya: 0, leo: 0 }, createdAt: '2026-12-21T12:00:00.000Z',
}, currency, rates.values[currency]!)
const ramen = entered('ramen', 'Ramen', 9600, 'JPY')
const payment = convertTypedExpense({ ...createSettlementPayment('trip', { from: maya, to: leo, amount: 200 }, 100, 'paid', '2026-12-22T12:00:00.000Z'), amount: 10000, shares: { leo: 10000 } }, 'JPY', 160)
const noRates = (): Promise<ExchangeRates> => Promise.reject(new Error('offline'))

type Props = Partial<Parameters<typeof GroupDashboard>[0]>
function setup(props: Props = {}, locale: AppLocale = 'en') {
  const ui = (changes: Props = {}) => (
    <LocalizationProvider initialLocale={locale}>
      <GroupDashboard group={trip} members={members} expenses={[ramen, payment, hotel]} query="" activityFeedback={null} currentMemberId="me"
        onViewCurrencyChange={vi.fn()} onCurrencyChange={vi.fn()} onRatesChange={vi.fn().mockResolvedValue(true)} ratesClient={{ latest: noRates }} {...props} {...changes} />
    </LocalizationProvider>
  )
  const view = render(ui())
  return { user: userEvent.setup(), update: (changes: Props) => view.rerender(ui(changes)), ...view }
}

const switchButton = () => screen.queryByRole('button', { name: /^See amounts in / })
const summary = () => screen.getByRole('region', { name: 'Activity summary' })
const row = (title: string) => screen.getByText(title).closest('.expense-entry') as HTMLElement
const openOptions = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Activity options' }))

describe('seeing amounts in a chosen currency', () => {
  it('offers the switch only when an activity uses more than one currency', () => {
    const { update } = setup({ expenses: [hotel] })
    expect(switchButton()).not.toBeInTheDocument()
    expect(screen.getByText('3 people · USD')).toBeInTheDocument()
    update({ expenses: [ramen, hotel] })
    expect(switchButton()).toHaveAccessibleName('See amounts in USD. Change currency')
    expect(screen.getByText('3 people')).toBeInTheDocument()
    update({ expenses: [ramen, hotel], viewCurrency: 'JPY' })
    expect(summary()).toHaveTextContent('¥19,200')
    update({ expenses: [hotel], viewCurrency: 'JPY' })
    expect(switchButton()).not.toBeInTheDocument()
    expect(summary()).toHaveTextContent('$480.00')
  })

  it('lists currencies in use first, then the others that have a rate', async () => {
    const onViewCurrencyChange = vi.fn()
    const { user } = setup({ onViewCurrencyChange })
    await user.click(switchButton()!)
    expect(screen.getByText('See amounts in')).toBeVisible()
    const names = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('option').map(option => option.getAttribute('aria-label'))
    expect(names('Used in this activity')).toEqual(['US dollar', 'Japanese yen'])
    expect(names('More currencies')).toEqual(['Euro', 'Chinese yuan'])
    await user.click(screen.getByRole('option', { name: 'Chinese yuan' }))
    expect(onViewCurrencyChange).toHaveBeenCalledExactlyOnceWith('CNY')
  })

  it('shows what was paid as it was paid, and what it means in the chosen currency', () => {
    const { update } = setup()
    expect(within(row('Ramen')).getAllByText('You paid ¥9,600')).toHaveLength(1)
    expect(within(row('Ramen')).getByText('you lent $40.00')).toBeInTheDocument()
    expect(within(row('Hotel')).getByText('Leo paid $480.00')).toBeInTheDocument()
    expect(within(row('Hotel')).getByText('you owe $160.00')).toBeInTheDocument()
    expect(within(row('Maya paid Leo')).getByText('¥10,000')).toBeInTheDocument()

    update({ viewCurrency: 'JPY' })
    expect(within(row('Ramen')).getByText('You paid ¥9,600')).toBeInTheDocument()
    expect(within(row('Ramen')).getByText('you lent ¥6,400')).toBeInTheDocument()
    expect(within(row('Hotel')).getByText('Leo paid $480.00')).toBeInTheDocument()
    expect(within(row('Hotel')).getByText('you owe ¥25,600')).toBeInTheDocument()
    expect(within(row('Maya paid Leo')).getByText('¥10,000')).toBeInTheDocument()
  })

  it('shows the summary, who owes whom, people and categories in the chosen currency', async () => {
    const { user, container } = setup({ viewCurrency: 'JPY', onCategoriesChange: vi.fn() })
    expect(summary()).toHaveTextContent('You owe')
    expect(summary()).toHaveTextContent('Total spent¥86,400')
    expect(summary()).toHaveTextContent('¥28,800')
    const rail = container.querySelector('.activity-rail')!
    expect(rail.querySelector('.settlements-panel')).toHaveTextContent('¥19,200')
    expect(rail.querySelector('.members-panel')).toHaveTextContent('−¥19,200')
    expect(rail).not.toHaveTextContent('$')
    await user.click(screen.getByRole('tab', { name: 'Categories' }))
    expect(container.querySelector('.category-summary')).toHaveTextContent('¥86,400')
  })

  it('falls back to the main currency when the chosen one has no rate', () => {
    setup({ viewCurrency: 'KRW' })
    expect(switchButton()).toHaveAccessibleName('See amounts in USD. Change currency')
    expect(summary()).toHaveTextContent('$540.00')
  })

  it('adds the code when a symbol could mean another currency in the activity', () => {
    setup({ expenses: [ramen, entered('tea', 'Tea', 70, 'CNY'), hotel] })
    expect(within(row('Ramen')).getByText('You paid ¥9,600 JPY')).toBeInTheDocument()
    expect(within(row('Tea')).getByText('You paid ¥70.00 CNY')).toBeInTheDocument()
    expect(within(row('Hotel')).getByText('Leo paid $480.00')).toBeInTheDocument()
  })

  it('still switches while editing is paused, and in Chinese', async () => {
    const onViewCurrencyChange = vi.fn()
    const { user } = setup({ readOnly: true, onViewCurrencyChange }, 'zh-CN')
    await user.click(screen.getByRole('button', { name: '以美元显示金额。更改货币' }))
    expect(screen.getByText('显示金额的货币')).toBeVisible()
    await user.click(screen.getByRole('option', { name: '日元' }))
    expect(onViewCurrencyChange).toHaveBeenCalledWith('JPY')
  })
})

describe('currency options', () => {
  it('locks the main currency while others are in use, and says why', async () => {
    const { user, update } = setup()
    await openOptions(user)
    expect(screen.getByText('Main currency')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Activity currency, USD' })).not.toBeInTheDocument()
    expect(screen.getByText('This can’t change while entries use other currencies. To see amounts in another one, use the switch beside your balance.')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Exchange rates' })).toBeVisible()
    update({ expenses: [hotel] })
    expect(screen.getByRole('button', { name: 'Activity currency, USD' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Exchange rates' })).not.toBeInTheDocument()
    expect(screen.queryByText('Main currency')).not.toBeInTheDocument()
  })

  it('closes after new rates are saved, and stays open when they are not', async () => {
    const onRatesChange = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const { user } = setup({ onRatesChange })
    await openOptions(user)
    const field = screen.getByLabelText(/Japanese yen/)
    await user.clear(field)
    await user.type(field, '150')
    await user.click(screen.getByRole('button', { name: 'Save rates' }))
    expect(onRatesChange).toHaveBeenCalledWith(expect.objectContaining({ base: 'USD', values: { JPY: 150, EUR: 0.9, CNY: 7 } }))
    expect(screen.getByLabelText(/Japanese yen/)).toHaveValue(150)
    await user.click(screen.getByRole('button', { name: 'Save rates' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the rates without editing while editing is paused', async () => {
    const { user } = setup({ readOnly: true, onRatesChange: undefined, onCurrencyChange: undefined })
    await openOptions(user)
    expect(screen.getByText('1 USD = 160 JPY')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Save rates' })).not.toBeInTheDocument()
    expect(screen.queryByText(/This can’t change while/)).not.toBeInTheDocument()
  })
})
