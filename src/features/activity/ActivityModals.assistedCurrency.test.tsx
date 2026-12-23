import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, ExchangeRates, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { AiExpenseReadyDraft } from '../aiExpense/aiExpenseContract'
import { prepareReceiptImage } from '../receiptSplit/receiptImage'
import { ExpenseModal } from './ActivityModals'

vi.mock('../receiptSplit/receiptImage', () => ({ prepareReceiptImage: vi.fn() }))

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const members = [CURRENT_USER, maya]
const plain: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD' }
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, EUR: 0.93472 } }
const draft = (title: string, amount: number, overrides: Partial<AiExpenseReadyDraft> = {}): AiExpenseReadyDraft => ({
  status: 'ready', title, amountCents: amount * 100, payerId: 'me', splitMethod: 'equal', participantIds: ['me', 'maya'], exactSharesCents: [], ...overrides,
})

type Props = Partial<Parameters<typeof ExpenseModal>[0]>
function setup(drafts: AiExpenseReadyDraft[], props: Props = {}) {
  const parseBatch = vi.fn().mockResolvedValue({ status: 'ready_batch', drafts })
  const ratesClient = { latest: vi.fn().mockResolvedValue(latest) }
  const onSave = vi.fn()
  const onSaveMany = vi.fn()
  const view = render(
    <LocalizationProvider initialLocale="en">
      <ExpenseModal group={plain} members={members} aiExpenseClient={{ parseBatch }} ratesClient={ratesClient} onClose={vi.fn()} onSave={onSave} onSaveMany={onSaveMany} {...props} />
    </LocalizationProvider>,
  )
  return { ...view, user: userEvent.setup(), parseBatch, ratesClient, onSave, onSaveMany }
}

const currencyButton = () => screen.queryByRole('button', { name: /^Currency, / })
async function describe_(user: UserEvent, currency?: string) {
  await user.click(screen.getByRole('tab', { name: 'Describe' }))
  if (currency) {
    await user.click(currencyButton()!)
    await user.click(screen.getByRole('option', { name: currency }))
  }
  await user.type(screen.getByLabelText('Expense description'), 'I paid for two things and split them with Maya')
  await user.click(screen.getByRole('button', { name: /Create draft/ }))
}

describe('describing expenses in another currency', () => {
  it('sends the chosen currency and fills in the form with it', async () => {
    const { user, parseBatch, onSave } = setup([draft('Something', 4800)])
    await describe_(user, 'Japanese yen')
    expect(await screen.findByText('AI draft ready')).toBeVisible()
    expect(parseBatch).toHaveBeenCalledWith(expect.objectContaining({ currency: 'JPY' }))
    expect(currencyButton()).toHaveAccessibleName('Currency, JPY. Change currency')
    expect(await screen.findByText('= $29.68')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save expense' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ amount: 29.68, original: { currency: 'JPY', amount: 4800 } })
    expect(onSave.mock.calls[0][2]).toMatchObject({ values: latest.values })
  })

  it('offers the same choice for speaking', async () => {
    const { user } = setup([])
    await user.click(screen.getByRole('tab', { name: 'Speak' }))
    expect(currencyButton()).toHaveAccessibleName('Currency, USD. Change currency')
  })

  it('saves every draft of a batch in the chosen currency, with one set of rates', async () => {
    const tickets = draft('Tickets', 2400, { splitMethod: 'exact', exactSharesCents: [{ memberId: 'me', amountCents: 80_000 }, { memberId: 'maya', amountCents: 160_000 }] })
    const { user, onSave, onSaveMany } = setup([draft('Ramen', 4800), tickets])
    await describe_(user, 'Japanese yen')
    expect(await screen.findByText('¥4,800')).toBeVisible()
    expect(screen.getByText('¥2,400')).toBeVisible()
    expect(screen.getByText('= $44.52')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save 2 expenses' }))
    expect(onSave).not.toHaveBeenCalled()
    const [saved, rates] = onSaveMany.mock.calls[0] as [Expense[], ExchangeRates]
    expect(saved.map(expense => [expense.amount, expense.original?.amount])).toEqual([[29.68, 4800], [14.84, 2400]])
    expect(saved[1]).toMatchObject({ shares: { me: 4.95, maya: 9.89 }, original: { shares: { me: 800, maya: 1600 } } })
    expect(rates.values).toEqual(latest.values)
    expect(rates.setAt).toBe(saved[0].createdAt)
  })

  it('keeps the currency fixed while one draft is edited', async () => {
    const { user, onSaveMany } = setup([draft('Ramen', 4800), draft('Tea', 2400)])
    await describe_(user, 'Japanese yen')
    await user.click(await screen.findByRole('button', { name: 'Edit Ramen' }))
    expect(currencyButton()).not.toBeInTheDocument()
    expect(screen.getByText('JPY', { selector: '.entry-currency-fixed b' })).toBeVisible()
    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '16174')
    expect(screen.getByText('= $100.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Update draft' }))
    expect(screen.getByText('¥16,174')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save 2 expenses' }))
    expect(onSaveMany.mock.calls[0][0][0]).toMatchObject({ amount: 100, original: { amount: 16174 } })
  })

  it('waits for a rate, and for every draft to be large enough', async () => {
    const { user, onSaveMany } = setup([draft('Ramen', 4800), draft('Sticker', 1)], { ratesClient: { latest: vi.fn().mockRejectedValue(new Error('offline')) } })
    await describe_(user, 'Japanese yen')
    expect(await screen.findByText('Couldn’t get the exchange rate')).toBeVisible()
    const save = screen.getByRole('button', { name: 'Save 2 expenses' })
    expect(save).toBeDisabled()
    const rate = screen.getByLabelText(/Rate for this activity/)
    await user.type(rate, '1000')
    expect(screen.getByRole('alert')).toHaveTextContent('This comes to less than $0.01.')
    expect(save).toBeDisabled()
    await user.clear(rate)
    await user.type(rate, '100')
    await user.click(save)
    expect(onSaveMany.mock.calls[0][1].values).toEqual({ JPY: 100 })
  })

  it('saves drafts one by one when the page has no batch save', async () => {
    const { user, onSave } = setup([draft('Ramen', 4800), draft('Tea', 2400)], { onSaveMany: undefined })
    await describe_(user, 'Japanese yen')
    await screen.findByText('= $44.52')
    await user.click(screen.getByRole('button', { name: 'Save 2 expenses' }))
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSave.mock.calls[1][0]).toMatchObject({ amount: 14.84 })
    expect(onSave.mock.calls[1][2].values).toEqual(latest.values)
  })

  it('leaves a main-currency batch as it was', async () => {
    const { user, parseBatch, ratesClient, onSaveMany } = setup([draft('Ramen', 48), draft('Tea', 24)])
    await describe_(user)
    expect(await screen.findByText('$48.00')).toBeVisible()
    expect(parseBatch).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }))
    await user.click(screen.getByRole('button', { name: 'Save 2 expenses' }))
    expect(onSaveMany.mock.calls[0]).toHaveLength(1)
    expect(onSaveMany.mock.calls[0][0][0]).not.toHaveProperty('original')
    expect(ratesClient.latest).not.toHaveBeenCalled()
  })

  it('starts a receipt in the form’s currency and passes on its rates', async () => {
    vi.mocked(prepareReceiptImage).mockResolvedValue({ dataUrl: 'data:image/jpeg;base64,QQ==', width: 1, height: 1 })
    const parse = vi.fn().mockResolvedValue({
      version: 1, merchant: 'Ichiran', currency: null, purchasedAt: null, charges: [], subtotalCents: 180_000, totalCents: 180_000, unresolvedLines: [],
      items: [{ id: 'item-1', name: 'Ramen', quantity: 1, unitPriceCents: 180_000, totalCents: 180_000, details: [], sourceLines: [], confidence: 'high' }],
    })
    const { user, container, onSave } = setup([], { receiptClient: { parse } })
    await user.click(currencyButton()!)
    await user.click(screen.getByRole('option', { name: 'Japanese yen' }))
    await screen.findByText(/^1 USD = /)
    await user.click(screen.getByRole('tab', { name: 'Receipt' }))
    await user.upload(container.ownerDocument.querySelectorAll<HTMLInputElement>('input[type="file"]')[1], new File(['photo'], 'receipt.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(parse).toHaveBeenCalledWith(expect.objectContaining({ currency: 'JPY' })))
    await user.click(await screen.findByRole('button', { name: 'Assign dishes' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Assign Ramen to Maya' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ amount: 11.13, shares: { maya: 11.13 }, original: { currency: 'JPY', amount: 1800 } })
    expect(onSave.mock.calls[0][2].values).toEqual(latest.values)
  })
})
