import { render, screen, waitFor } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { convertTypedExpense } from '../../domain/exchange'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { AppLocale } from '../../i18n/localization'
import { SettleUpModal } from './ActivityModals'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const plain: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD' }
const setAt = '2026-12-20T00:00:00.000Z'
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, EUR: 0.93472 } }
const trip: ActivityGroup = { ...plain, rates: { base: 'USD', setAt, values: { JPY: 161.74, EUR: 0.93472 } } }
const settlement = { from: CURRENT_USER, to: maya, amount: 118.34 }
/** Maya paid for both: $100, of which half is owed. */
const ramen: Expense = convertTypedExpense({
  id: 'ramen', groupId: 'trip', title: 'Ramen', amount: 16174, payerId: 'maya', splitMethod: 'equal', shares: { me: 0, maya: 0 }, createdAt: setAt,
}, 'JPY', 161.74)
const hotel: Expense = { id: 'hotel', groupId: 'trip', title: 'Hotel', amount: 80, payerId: 'me', splitMethod: 'equal', shares: { me: 40, maya: 40 }, createdAt: setAt }

type Props = Partial<Parameters<typeof SettleUpModal>[0]>
function setup(props: Props = {}, locale: AppLocale = 'en') {
  const onSave = vi.fn()
  const ratesClient = { latest: vi.fn().mockResolvedValue(latest) }
  render(
    <LocalizationProvider initialLocale={locale}>
      <SettleUpModal group={trip} settlement={settlement} members={[CURRENT_USER, maya]} ratesClient={ratesClient} onSave={onSave} onClose={vi.fn()} {...props} />
    </LocalizationProvider>,
  )
  return {
    user: userEvent.setup(),
    onSave,
    ratesClient,
    saved: () => ({ payment: onSave.mock.calls[0][0] as Expense, rates: onSave.mock.calls[0][2] as ExchangeRates | undefined }),
  }
}

const amount = () => screen.getByLabelText('Payment amount')
const record = () => screen.getByRole('button', { name: 'Record payment' })
async function pickCurrency(user: UserEvent, name: string) {
  await user.click(screen.getByRole('button', { name: /^Currency, / }))
  await user.click(screen.getByRole('option', { name }))
}
async function retype(user: UserEvent, field: HTMLElement, text: string) {
  await user.clear(field)
  await user.type(field, text)
}

describe('paying back in another currency', () => {
  it('opens in the main currency as before, and asks for no rate', async () => {
    const { user, onSave, ratesClient, saved } = setup({ group: plain })
    expect(amount()).toHaveValue(118.34)
    expect(screen.getByText('Suggested amount: $118.34')).toBeVisible()
    expect(screen.queryByText('This settles it in full')).not.toBeInTheDocument()
    await user.click(record())
    expect(onSave.mock.calls[0]).toHaveLength(2)
    expect(saved().payment).not.toHaveProperty('original')
    expect(ratesClient.latest).not.toHaveBeenCalled()
  })

  it('keeps cents when yen is the main currency', () => {
    setup({ group: { ...plain, currency: 'JPY' }, settlement: { ...settlement, amount: 1200.5 } })
    expect((amount() as HTMLInputElement).value).toBe('1200.50')
    expect(amount()).toHaveAttribute('max', '1200.50')
    expect(record()).toBeEnabled()
  })

  it('opens in the currency someone chose to see, and the filled-in amount clears the debt exactly', async () => {
    const { user, saved } = setup({ initialCurrency: 'JPY' })
    expect(amount()).toHaveValue(19140)
    expect(screen.getByText('= $118.34')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('This settles it in full')
    expect(screen.getByRole('status')).toHaveTextContent('Full amount: $118.34')
    expect(screen.queryByRole('button', { name: 'Pay in full' })).not.toBeInTheDocument()
    await user.click(record())
    const { payment, rates } = saved()
    expect(payment).toMatchObject({ kind: 'settlement', amount: 118.34, shares: { maya: 118.34 }, original: { currency: 'JPY', amount: 19140, savedAt: payment.createdAt } })
    expect(rates).toBeUndefined()
  })

  it('says how much is left after a smaller payment, and can fill in the rest again', async () => {
    const { user, saved } = setup({ initialCurrency: 'JPY' })
    await retype(user, amount(), '10000')
    expect(screen.getByRole('status')).toHaveTextContent('$56.51 left after this')
    await user.click(screen.getByRole('button', { name: 'Pay in full' }))
    expect(amount()).toHaveValue(19140)
    await retype(user, amount(), '10000')
    await user.click(record())
    expect(saved().payment).toMatchObject({ amount: 61.83, original: { currency: 'JPY', amount: 10000 } })
  })

  it('blocks more than the debt, nothing, and less than a cent', async () => {
    const { user } = setup({ initialCurrency: 'JPY' })
    await retype(user, amount(), '19141')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter ¥19,140 or less.')
    expect(record()).toBeDisabled()
    await user.clear(amount())
    expect(record()).toBeDisabled()
    await user.type(amount(), '0.5')
    expect(screen.getByRole('alert')).toHaveTextContent('This comes to less than $0.01.')
    expect(record()).toBeDisabled()
  })

  it('fills in the debt again when the currency changes, until someone types an amount', async () => {
    const { user } = setup()
    await pickCurrency(user, 'Japanese yen')
    expect(amount()).toHaveValue(19140)
    await pickCurrency(user, 'Euro')
    expect(amount()).toHaveValue(110.61)
    await retype(user, amount(), '50')
    await pickCurrency(user, 'Japanese yen')
    expect(amount()).toHaveValue(50)
  })

  it('gets and saves the rates when the payment is the first in another currency', async () => {
    const { user, ratesClient, saved } = setup({ group: plain })
    await pickCurrency(user, 'Japanese yen')
    await waitFor(() => expect(amount()).toHaveValue(19140))
    expect(ratesClient.latest).toHaveBeenCalledExactlyOnceWith('USD')
    await user.click(record())
    expect(saved().rates).toMatchObject({ base: 'USD', values: latest.values })
  })

  it('waits for a rate when none can be fetched', async () => {
    const { user, saved } = setup({ group: plain, ratesClient: { latest: vi.fn().mockRejectedValue(new Error('offline')) } })
    await pickCurrency(user, 'Japanese yen')
    expect(await screen.findByText('Couldn’t get the exchange rate')).toBeVisible()
    expect(amount()).toHaveValue(null)
    expect(record()).toBeDisabled()
    await user.type(screen.getByLabelText(/Rate for this activity/), '100')
    expect(amount()).toHaveValue(11834)
    await user.click(record())
    expect(saved().rates!.values).toEqual({ JPY: 100 })
  })

  it('works out the debt again when a new rate changes other entries', async () => {
    const { user, saved } = setup({ settlement: { ...settlement, amount: 50 }, expenses: [ramen], initialCurrency: 'JPY' })
    expect(amount()).toHaveValue(8087)
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await retype(user, screen.getByLabelText(/Rate for this activity/), '100')
    expect(amount()).toHaveValue(8087)
    expect(screen.getByRole('status')).toHaveTextContent('Full amount: $80.87')
    await user.click(record())
    expect(saved().payment).toMatchObject({ amount: 80.87, original: { amount: 8087 } })
    expect(saved().rates!.values.JPY).toBe(100)
  })

  it('stops when a new rate means nothing is owed any more', async () => {
    const { user } = setup({ settlement: { ...settlement, amount: 10 }, expenses: [ramen, hotel], initialCurrency: 'JPY' })
    await user.click(screen.getByRole('button', { name: /Edit rate/ }))
    await retype(user, screen.getByLabelText(/Rate for this activity/), '1000')
    expect(screen.getByRole('alert')).toHaveTextContent('With this rate, nothing is owed here. Check the rate.')
    expect(record()).toBeDisabled()
  })

  it('reads in Chinese', async () => {
    const { user } = setup({ initialCurrency: 'JPY' }, 'zh-CN')
    expect(screen.getByRole('status')).toHaveTextContent('将全部还清')
    await retype(user, screen.getByLabelText('还款金额'), '10000')
    expect(screen.getByRole('status')).toHaveTextContent('还剩 $56.51')
  })
})
