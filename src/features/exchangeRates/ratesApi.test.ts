import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRatesClient } from './ratesApi'

const now = () => new Date('2026-12-22T12:00:00.000Z')
const rows = [
  { date: '2026-12-22', base: 'USD', quote: 'EUR', rate: 0.93472 },
  { date: '2026-12-22', base: 'USD', quote: 'JPY', rate: 161.74 },
]
const respond = (body: unknown, status = 200) => vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('rates client', () => {
  it('asks once for every other currency and sends nothing but currency codes', async () => {
    const request = respond(rows)
    await expect(createRatesClient(request, now).latest('USD')).resolves.toEqual({
      base: 'USD', setAt: '2026-12-22T12:00:00.000Z', values: { EUR: 0.93472, JPY: 161.74 },
    })
    expect(request).toHaveBeenCalledTimes(1)
    const [url, options] = request.mock.calls[0]
    expect(url).toBe('https://api.frankfurter.dev/v2/rates?base=USD&quotes=EUR,GBP,CNY,JPY,CAD,AUD,HKD,SGD,KRW,INR,CHF,NZD,TWD,THB')
    expect(options).toEqual({ signal: expect.any(AbortSignal), credentials: 'omit', referrerPolicy: 'no-referrer' })
  })

  it('leaves out currencies it does not know, for another base, or with an unusable rate', async () => {
    const request = respond([
      ...rows,
      { base: 'USD', quote: 'XYZ', rate: 2 },
      { base: 'USD', quote: 'USD', rate: 1 },
      { base: 'EUR', quote: 'GBP', rate: 0.8 },
      { base: 'USD', quote: 'THB', rate: 0 },
      { base: 'USD', quote: 'KRW', rate: 5_000_000 },
    ])
    expect((await createRatesClient(request, now).latest('USD')).values).toEqual({ EUR: 0.93472, JPY: 161.74 })
  })

  it.each([
    ['an error status', respond(rows, 503)],
    ['a body of another shape', respond({ rates: { JPY: 161.74 } })],
    ['no usable rates', respond([])],
    ['a body that is not JSON', vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>'))],
    ['a network failure', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'))],
  ])('fails on %s', async (_, request) => {
    await expect(createRatesClient(request, now).latest('USD')).rejects.toThrow()
  })

  it('gives up after 5 seconds', async () => {
    vi.useFakeTimers()
    const request = vi.fn<typeof fetch>((_, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(new DOMException('Timed out', 'AbortError')))
    }))
    const result = createRatesClient(request, now).latest('USD')
    const outcome = expect(result).rejects.toThrow('Timed out')
    await vi.advanceTimersByTimeAsync(4_999)
    expect(request.mock.calls[0][1]!.signal!.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await outcome
  })

  it('uses the browser and the current time by default', async () => {
    vi.stubGlobal('fetch', respond(rows))
    const before = Date.now()
    const rates = await createRatesClient().latest('USD')
    expect(Date.parse(rates.setAt)).toBeGreaterThanOrEqual(before)
  })
})
