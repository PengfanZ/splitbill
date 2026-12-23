import { render, screen } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrencyCode } from '../../domain/currency'
import type { ActivityGroup, ExchangeRates, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { ReceiptDraft } from './receiptContract'
import { prepareReceiptImage } from './receiptImage'
import { ReceiptSplitFlow } from './ReceiptSplitFlow'

vi.mock('./receiptImage', () => ({ prepareReceiptImage: vi.fn() }))

const members: Member[] = [
  { id: 'a', name: 'Avery', initials: 'A', color: '#111' },
  { id: 'b', name: 'Blair', initials: 'B', color: '#222' },
]
const group: ActivityGroup = { id: 'dinner', name: 'Dinner', emoji: '🍜', memberIds: ['a', 'b'], currency: 'USD' }
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, CNY: 7.02 } }
const line = { quantity: 1, details: [], sourceLines: [], confidence: 'high' as const }
/** ¥1,800 + ¥1,200 + 8% tax = ¥3,240, or $20.03. */
const receipt = (currency: CurrencyCode | null): ReceiptDraft => ({
  version: 1, merchant: 'Ichiran', currency, purchasedAt: null, subtotalCents: 300_000, totalCents: 324_000, unresolvedLines: [],
  items: [
    { ...line, id: 'item-1', name: 'Ramen', unitPriceCents: 180_000, totalCents: 180_000 },
    { ...line, id: 'item-2', name: 'Bao', unitPriceCents: 120_000, totalCents: 120_000 },
  ],
  charges: [{ id: 'charge-1', type: 'tax', label: 'Tax 8%', amountCents: 24_000, rateBasisPoints: 800, confidence: 'high' }],
})

type Props = Partial<Parameters<typeof ReceiptSplitFlow>[0]>
async function setup(currency: CurrencyCode | null, props: Props = {}) {
  const parse = vi.fn().mockResolvedValue(receipt(currency))
  const ratesClient = { latest: vi.fn().mockResolvedValue(latest) }
  const onSave = vi.fn()
  const { container } = render(
    <LocalizationProvider initialLocale="en">
      <ReceiptSplitFlow client={{ parse }} group={group} members={members} ratesClient={ratesClient} onBackToManual={vi.fn()} onSave={onSave} {...props} />
    </LocalizationProvider>,
  )
  const user = userEvent.setup()
  await user.upload(container.querySelectorAll<HTMLInputElement>('input[type="file"]')[1], new File(['photo'], 'receipt.jpg', { type: 'image/jpeg' }))
  await screen.findByText('Review the receipt')
  return { user, parse, ratesClient, onSave, saved: () => onSave.mock.calls[0] as [Expense, ExchangeRates | undefined] }
}
const assign = () => screen.getByRole('button', { name: 'Assign dishes' })
const currencyButton = () => screen.getByRole('button', { name: /^Currency, / })
async function pickCurrency(user: UserEvent, name: string) {
  await user.click(currencyButton())
  await user.click(screen.getByRole('option', { name }))
}
async function assignAndSave(user: UserEvent) {
  await user.click(assign())
  await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
  await user.click(screen.getByRole('button', { name: 'Next dish' }))
  await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
  await user.click(screen.getByRole('button', { name: 'Review split' }))
}

beforeEach(() => {
  vi.mocked(prepareReceiptImage).mockResolvedValue({ dataUrl: 'data:image/jpeg;base64,QQ==', width: 1, height: 1 })
})

describe('a receipt in another currency', () => {
  it('uses the detected currency and saves each share converted', async () => {
    const { user, parse, ratesClient, onSave, saved } = await setup('JPY')
    expect(parse).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD' }))
    expect(currencyButton()).toHaveAccessibleName('Currency, JPY. Change currency')
    expect(await screen.findByText('= $20.03')).toBeVisible()
    expect(ratesClient.latest).toHaveBeenCalledExactlyOnceWith('USD')
    expect(screen.getByText('¥3,000')).toBeVisible()
    await assignAndSave(user)
    expect(screen.getByText('¥3,240')).toBeVisible()
    expect(screen.getByText('= $20.03')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    const [expense, rates] = saved()
    expect(expense).toMatchObject({ amount: 20.03, shares: { a: 12.02, b: 8.01 }, original: { currency: 'JPY', amount: 3240, shares: { a: 1944, b: 1296 }, savedAt: expense.createdAt } })
    expect(rates).toEqual({ ...latest, setAt: expense.createdAt })
    expect(onSave).toHaveBeenCalledOnce()
  })

  it('lets a wrongly detected currency be changed', async () => {
    const { user, saved } = await setup('CNY')
    await pickCurrency(user, 'Japanese yen')
    expect(await screen.findByText('= $20.03')).toBeVisible()
    await assignAndSave(user)
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(saved()[0].original).toMatchObject({ currency: 'JPY' })
  })

  it('can go back to the main currency', async () => {
    const { user, saved } = await setup('JPY')
    await pickCurrency(user, 'US dollar')
    await assignAndSave(user)
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(saved()).toHaveLength(1)
    expect(saved()[0]).toMatchObject({ amount: 3240 })
    expect(saved()[0]).not.toHaveProperty('original')
  })

  it('starts in the given currency when none is detected', async () => {
    const { parse } = await setup(null, { group: { ...group, rates: latest }, initialCurrency: 'JPY' })
    expect(parse).toHaveBeenCalledWith(expect.objectContaining({ currency: 'JPY' }))
    expect(currencyButton()).toHaveAccessibleName('Currency, JPY. Change currency')
    expect(screen.getByText('= $20.03')).toBeVisible()
  })

  it('waits for a rate when none can be fetched', async () => {
    const { user } = await setup('JPY', { ratesClient: { latest: vi.fn().mockRejectedValue(new Error('offline')) } })
    expect(await screen.findByText('Couldn’t get the exchange rate')).toBeVisible()
    expect(assign()).toBeDisabled()
    await user.type(screen.getByLabelText(/Rate for this activity/), '100')
    expect(assign()).toBeEnabled()
  })

  it('stops at the end when a tip makes the converted total too large to save', async () => {
    const { user } = await setup('JPY')
    await user.click(await screen.findByRole('button', { name: /Edit rate/ }))
    const rate = screen.getByLabelText(/Rate for this activity/)
    await user.clear(rate)
    await user.type(rate, '0.0000033')
    await assignAndSave(user)
    expect(screen.getByRole('button', { name: 'Add receipt expense' })).toBeEnabled()
    await user.clear(screen.getByLabelText('Tip percentage'))
    await user.type(screen.getByLabelText('Tip percentage'), '100')
    expect(screen.getByRole('alert')).toHaveTextContent('With this rate, an amount is too large to save.')
    expect(screen.getByRole('button', { name: 'Add receipt expense' })).toBeDisabled()
  })
})
