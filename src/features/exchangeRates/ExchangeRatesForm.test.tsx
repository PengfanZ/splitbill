import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CurrencyCode } from '../../domain/currency'
import { convertTypedExpense } from '../../domain/exchange'
import type { ActivityGroup, ExchangeRates, Expense } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import type { AppLocale } from '../../i18n/localization'
import { ExchangeRatesForm } from './ExchangeRatesForm'

const setAt = '2026-12-20T12:00:00.000Z'
const group: ActivityGroup = { id: 'trip', name: 'Trip', emoji: '✈', memberIds: ['me'], currency: 'USD', rates: { base: 'USD', setAt, values: { JPY: 160, EUR: 0.9, CNY: 7 } } }
const latest: ExchangeRates = { base: 'USD', setAt: '2026-12-22T00:00:00.000Z', values: { JPY: 161.74, EUR: 0.93472, KRW: 1337.48 } }
const entry = (id: string, currency: CurrencyCode, amount: number): Expense => convertTypedExpense({
  id, groupId: 'trip', title: id, amount, payerId: 'me', splitMethod: 'equal', shares: { me: 0 }, createdAt: setAt,
}, currency, group.rates!.values[currency]!)
const expenses = [entry('ramen', 'JPY', 1600), entry('train', 'JPY', 3200), entry('museum', 'EUR', 18)]

function setup({ client = { latest: vi.fn().mockResolvedValue(latest) }, activity = group, entries = expenses, locale = 'en' as AppLocale } = {}) {
  const onSave = vi.fn()
  render(<LocalizationProvider initialLocale={locale}><ExchangeRatesForm group={activity} expenses={entries} client={client} onSave={onSave} /></LocalizationProvider>)
  return { user: userEvent.setup(), onSave, client, saved: () => onSave.mock.calls[0][0] as ExchangeRates }
}
const yen = () => screen.getByLabelText(/Japanese yen/)
const euro = () => screen.getByLabelText(/Euro/)
const save = () => screen.getByRole('button', { name: 'Save rates' })

describe('ExchangeRatesForm', () => {
  it('lists one rate for each currency in use', () => {
    setup()
    expect(yen()).toHaveValue(160)
    expect(yen().closest('label')).toHaveTextContent('Japanese yen2 entries1 USD =JPY')
    expect(euro()).toHaveValue(1.11111)
    expect(euro().closest('label')).toHaveTextContent('Euro1 entry1 EUR =USD')
    expect(screen.queryByLabelText(/Chinese yuan/)).not.toBeInTheDocument()
    expect(screen.getByText(/^Set on Sun, Dec 20.*Everyone in this activity uses the same rates\.$/)).toBeVisible()
    expect(save()).toBeDisabled()
  })

  it('saves only a changed rate and says how many entries it recalculates', async () => {
    const { user, saved } = setup()
    await user.clear(yen())
    expect(save()).toBeDisabled()
    await user.type(yen(), '150')
    expect(screen.getByRole('status')).toHaveTextContent('Saving recalculates 2 entries and everyone’s balances.')
    await user.click(save())
    expect(saved()).toEqual({ base: 'USD', setAt: expect.any(String), values: { JPY: 150, EUR: 0.9, CNY: 7 } })
    expect(saved().setAt).not.toBe(setAt)
  })

  it('treats retyping the shown rate as no change', async () => {
    const { user } = setup()
    await user.clear(euro())
    await user.type(euro(), '1.11111')
    expect(save()).toBeDisabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('fills in today’s rates, and saves them only with Save rates', async () => {
    const { user, client, onSave, saved } = setup()
    await user.clear(yen())
    await user.type(yen(), '1')
    await user.click(screen.getByRole('button', { name: 'Use today’s rates' }))
    await waitFor(() => expect(yen()).toHaveValue(161.74))
    expect(euro()).toHaveValue(1.06984)
    expect(client.latest).toHaveBeenCalledExactlyOnceWith('USD')
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Saving recalculates 3 entries and everyone’s balances.')
    await user.click(save())
    expect(saved().values).toEqual({ JPY: 161.74, EUR: 0.93472, CNY: 7, KRW: 1337.48 })
  })

  it('says when the rates are already today’s', async () => {
    const { user } = setup({ client: { latest: vi.fn().mockResolvedValue({ ...latest, values: { JPY: 160, EUR: 0.9 } }) } })
    await user.click(screen.getByRole('button', { name: 'Use today’s rates' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('These are already today’s rates.'))
    expect(save()).toBeDisabled()
  })

  it.each([
    ['cannot be fetched', vi.fn().mockRejectedValue(new Error('offline'))],
    ['lack a currency in use', vi.fn().mockResolvedValue({ ...latest, values: { JPY: 161.74 } })],
  ])('keeps the rates when today’s %s', async (_, request) => {
    const { user } = setup({ client: { latest: request } })
    await user.click(screen.getByRole('button', { name: 'Use today’s rates' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t get today’s rates. These rates stay as they are.')
    expect(yen()).toHaveValue(160)
  })

  it('refuses an unusable rate and one that makes an amount too large to save', async () => {
    const { user, onSave } = setup()
    await user.clear(yen())
    await user.type(yen(), '0')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a rate greater than 0.')
    expect(save()).toBeDisabled()
    await user.clear(yen())
    await user.type(yen(), '0.0000001')
    expect(screen.getByRole('alert')).toHaveTextContent('With this rate, an amount is too large to save. Check the rate.')
    await user.type(yen(), '{Enter}')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('counts one entry, in Chinese too', async () => {
    const { user } = setup({ entries: [expenses[2]], locale: 'zh-CN' })
    await user.clear(screen.getByLabelText(/欧元/))
    await user.type(screen.getByLabelText(/欧元/), '2')
    expect(screen.getByRole('status')).toHaveTextContent('保存后会重新计算 1 条记录和所有人的余额。')
  })
})
