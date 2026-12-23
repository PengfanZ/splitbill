import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CurrencyCode } from '../../domain/currency'
import type { ActivityGroup, ExchangeRates } from '../../domain/models'
import { useEntryCurrency } from './useEntryCurrency'

const setAt = '2026-12-20T00:00:00.000Z'
const now = '2026-12-22T00:00:00.000Z'
const latest: ExchangeRates = { base: 'USD', setAt: now, values: { JPY: 161.74, EUR: 0.93472 } }
const plain: ActivityGroup = { id: 'trip', name: 'Trip', emoji: '✈', memberIds: ['me'], currency: 'USD' }
const withRates = (values: ExchangeRates['values'], base: CurrencyCode = 'USD'): ActivityGroup => ({ ...plain, currency: base, rates: { base, setAt, values } })

function deferred() {
  let resolve!: (rates: ExchangeRates) => void
  let reject!: (error: Error) => void
  const promise = new Promise<ExchangeRates>((onResolve, onReject) => { resolve = onResolve; reject = onReject })
  return { promise, resolve, reject }
}

function setup(group: ActivityGroup, client = { latest: vi.fn<(base: CurrencyCode) => Promise<ExchangeRates>>().mockResolvedValue(latest) }, initial: CurrencyCode = 'USD') {
  const view = renderHook(({ group: current }) => useEntryCurrency({ group: current, initial, client }), { initialProps: { group } })
  return { ...view, client }
}

describe('useEntryCurrency', () => {
  it('asks for nothing and saves nothing in the main currency', () => {
    const { result, client } = setup(plain)
    expect(result.current).toMatchObject({ main: 'USD', currency: 'USD', rate: 1, status: 'idle' })
    expect(result.current.ratesToSave(now)).toBeUndefined()
    expect(client.latest).not.toHaveBeenCalled()
  })

  it('fetches every rate the first time another currency is picked, and saves them all', async () => {
    const { result, client } = setup(plain)
    act(() => result.current.setCurrency('JPY'))
    expect(result.current).toMatchObject({ currency: 'JPY', rate: null, status: 'loading' })
    expect(result.current.ratesToSave(now)).toBeUndefined()
    await waitFor(() => expect(result.current).toMatchObject({ rate: 161.74, status: 'idle' }))
    expect(client.latest).toHaveBeenCalledExactlyOnceWith('USD')
    expect(result.current.ratesToSave(now)).toEqual({ base: 'USD', setAt: now, values: latest.values })
    act(() => result.current.setCurrency('EUR'))
    expect(result.current.rate).toBe(0.93472)
    act(() => result.current.setCurrency('USD'))
    expect(result.current.ratesToSave(now)).toBeUndefined()
    expect(client.latest).toHaveBeenCalledTimes(1)
  })

  it('uses the rate the activity already has without asking again', () => {
    const { result, client } = setup(withRates({ JPY: 150 }), undefined, 'JPY')
    expect(result.current).toMatchObject({ currency: 'JPY', rate: 150, status: 'idle' })
    act(() => result.current.setCurrency('JPY'))
    expect(result.current.ratesToSave(now)).toBeUndefined()
    expect(client.latest).not.toHaveBeenCalled()
  })

  it('adds missing rates without replacing one that was typed earlier', async () => {
    const { result } = setup(withRates({ JPY: 150 }))
    act(() => result.current.setCurrency('EUR'))
    await waitFor(() => expect(result.current.rate).toBe(0.93472))
    expect(result.current.ratesToSave(now)!.values).toEqual({ JPY: 150, EUR: 0.93472 })
  })

  it('asks for a rate when it cannot get one, and can try again', async () => {
    const client = { latest: vi.fn<(base: CurrencyCode) => Promise<ExchangeRates>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(latest) }
    const { result } = setup(plain, client)
    act(() => result.current.setCurrency('JPY'))
    await waitFor(() => expect(result.current).toMatchObject({ rate: null, status: 'failed' }))
    act(() => result.current.retry())
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current).toMatchObject({ rate: 161.74, status: 'idle' }))
  })

  it('uses a typed rate while offline', async () => {
    const client = { latest: vi.fn<(base: CurrencyCode) => Promise<ExchangeRates>>().mockRejectedValue(new Error('offline')) }
    const { result } = setup(plain, client)
    act(() => result.current.setCurrency('JPY'))
    await waitFor(() => expect(result.current.status).toBe('failed'))
    act(() => result.current.setRate(155))
    expect(result.current).toMatchObject({ rate: 155, status: 'idle' })
    expect(result.current.ratesToSave(now)).toEqual({ base: 'USD', setAt: now, values: { JPY: 155 } })
  })

  it('treats a currency missing from the response as having no rate', async () => {
    const { result } = setup(plain)
    act(() => result.current.setCurrency('THB'))
    await waitFor(() => expect(result.current).toMatchObject({ rate: null, status: 'failed' }))
  })

  it('changes a set rate only when asked for today’s', async () => {
    const { result, client } = setup(withRates({ JPY: 150, EUR: 0.9 }), undefined, 'JPY')
    act(() => result.current.fetchTodaysRate())
    expect(result.current).toMatchObject({ rate: 150, status: 'loading' })
    await waitFor(() => expect(result.current).toMatchObject({ rate: 161.74, status: 'idle' }))
    expect(client.latest).toHaveBeenCalledTimes(1)
    expect(result.current.ratesToSave(now)!.values).toEqual({ JPY: 161.74, EUR: 0.9 })
  })

  it('keeps the rate when today’s cannot be fetched or does not include the currency', async () => {
    const client = { latest: vi.fn<(base: CurrencyCode) => Promise<ExchangeRates>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...latest, values: { EUR: 1 } }) }
    const { result } = setup(withRates({ JPY: 150 }), client, 'JPY')
    act(() => result.current.fetchTodaysRate())
    await waitFor(() => expect(result.current).toMatchObject({ rate: 150, status: 'failed' }))
    act(() => result.current.fetchTodaysRate())
    await waitFor(() => expect(result.current).toMatchObject({ rate: 150, status: 'failed' }))
    act(() => result.current.setCurrency('USD'))
    expect(result.current.status).toBe('idle')
  })

  it('prefers rates another person set while the response was on its way', async () => {
    const response = deferred()
    const { result, rerender } = setup(plain, { latest: vi.fn().mockReturnValue(response.promise) })
    act(() => result.current.setCurrency('JPY'))
    rerender({ group: withRates({ JPY: 150 }) })
    await act(async () => response.resolve(latest))
    expect(result.current.rate).toBe(150)
    expect(result.current.ratesToSave(now)).toBeUndefined()
  })

  it('ignores a response and a typed rate for a main currency that has since changed', async () => {
    const response = deferred()
    const { result, rerender } = setup(plain, { latest: vi.fn().mockReturnValue(response.promise) })
    act(() => result.current.setCurrency('JPY'))
    rerender({ group: { ...plain, currency: 'GBP' } })
    await act(async () => response.resolve(latest))
    expect(result.current).toMatchObject({ main: 'GBP', rate: null, status: 'failed' })
    act(() => result.current.setRate(200))
    rerender({ group: plain })
    expect(result.current.rate).toBe(161.74)
  })

  it('has no rate while the typed one is unusable, and goes back to the last good one', () => {
    const { result } = setup(withRates({ JPY: 150 }), undefined, 'JPY')
    act(() => result.current.setRate(155))
    act(() => result.current.setRate(null))
    expect(result.current).toMatchObject({ rate: null, status: 'idle' })
    expect(result.current.ratesToSave(now)).toBeUndefined()
    act(() => result.current.discardUnusableRate())
    expect(result.current.rate).toBe(155)
    act(() => result.current.setRate(null))
    act(() => result.current.setCurrency('USD'))
    act(() => result.current.setCurrency('JPY'))
    expect(result.current.rate).toBe(155)
  })

  it('follows the main currency when another person changes it, unless another one was picked', () => {
    const { result, rerender } = setup(plain)
    rerender({ group: { ...plain, currency: 'EUR' } })
    expect(result.current).toMatchObject({ main: 'EUR', currency: 'EUR', rate: 1 })
    act(() => result.current.setCurrency('EUR'))
    rerender({ group: plain })
    expect(result.current.currency).toBe('USD')
  })

  it('does not ask twice while waiting', () => {
    const { result, client } = setup(plain, { latest: vi.fn().mockReturnValue(deferred().promise) })
    act(() => result.current.setCurrency('JPY'))
    act(() => result.current.setCurrency('EUR'))
    expect(client.latest).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('loading')
  })
})
