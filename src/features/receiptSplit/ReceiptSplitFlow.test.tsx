import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivityGroup, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import { installDeviceEntry } from '../aiExpense/deviceEntry'
import { receiptDraftFixture } from './receiptContract.test'
import { ReceiptApiError } from './receiptApi'
import { prepareReceiptImage } from './receiptImage'
import { ReceiptSplitFlow, receiptSplitTestables } from './ReceiptSplitFlow'

vi.mock('./receiptImage', () => ({ prepareReceiptImage: vi.fn() }))

const members: Member[] = [
  { id: 'a', name: 'Avery', initials: 'A', color: '#111' },
  { id: 'b', name: 'Blair', initials: 'B', color: '#222' },
  { id: 'c', name: 'Casey', initials: 'C', color: '#333' },
]
const group: ActivityGroup = {
  id: 'group-1', name: 'Dinner', emoji: '🍜', memberIds: members.map(member => member.id), currency: 'USD',
}

function renderFlow(options: {
  draft?: typeof receiptDraftFixture
  locale?: 'en' | 'zh-CN'
  members?: Member[]
  parseError?: Error
} = {}) {
  const flowMembers = options.members ?? members
  const flowGroup = { ...group, memberIds: flowMembers.map(member => member.id) }
  const onBackToManual = vi.fn()
  const onSave = vi.fn()
  const onConfirmed = vi.fn()
  const parse = options.parseError
    ? vi.fn().mockRejectedValue(options.parseError)
    : vi.fn().mockResolvedValue(options.draft ?? receiptDraftFixture)
  const view = render(
    <LocalizationProvider initialLocale={options.locale ?? 'en'}>
      <ReceiptSplitFlow client={{ parse }} group={flowGroup} members={flowMembers} onBackToManual={onBackToManual} onConfirmed={onConfirmed} onSave={onSave} />
    </LocalizationProvider>,
  )
  return { ...view, onBackToManual, onConfirmed, onSave, parse }
}

async function uploadReceipt(container: HTMLElement) {
  const user = userEvent.setup()
  const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]')
  await user.upload(inputs[1], new File(['photo'], 'receipt.jpg', { type: 'image/jpeg' }))
  return user
}

beforeEach(() => {
  vi.mocked(prepareReceiptImage).mockResolvedValue({
    dataUrl: 'data:image/jpeg;base64,QQ==', width: 1, height: 1,
  })
})

describe('receipt split flow', () => {
  it.each(['assign', 'confirm', 'invalid-confirm'])('safely reviews changed dish membership during %s', async stage => {
    const parse = vi.fn().mockResolvedValue(receiptDraftFixture)
    const onSave = vi.fn()
    const renderReceipt = (inactiveMemberIds: string[], displayedMembers = members) => <LocalizationProvider initialLocale="en"><ReceiptSplitFlow client={{ parse }} group={{ ...group, inactiveMemberIds }} members={displayedMembers} onBackToManual={vi.fn()} onSave={onSave} /></LocalizationProvider>
    const { container, rerender } = render(renderReceipt([]))
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
    if (stage !== 'assign') await user.click(screen.getByRole('button', { name: 'Review split' }))
    if (stage === 'invalid-confirm') rerender(renderReceipt([], [...members, members[0]]))
    else rerender(renderReceipt(['a']))
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing has been saved or redistributed')
    expect(screen.queryByRole('button', { name: 'Add receipt expense' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Review dishes' }))
    expect(screen.getByText('Dish 1 of 2')).toBeVisible()
    if (stage !== 'invalid-confirm') {
      expect(screen.getByRole('button', { name: 'Next dish' })).toBeDisabled()
      await user.click(screen.getByRole('button', { name: 'Assign Ramen to Blair' }))
      await user.click(screen.getByRole('button', { name: 'Next dish' }))
      expect(screen.getByRole('button', { name: 'Assign Bao to Blair' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Review split' }))
      expect(screen.getByRole('button', { name: 'Add receipt expense' })).toBeDisabled()
    }
    expect(onSave).not.toHaveBeenCalled()
  })
  it('excludes removed diners and requires a new payer if membership changes during review', async () => {
    const parse = vi.fn().mockResolvedValue(receiptDraftFixture)
    const onSave = vi.fn()
    const renderReceipt = (inactiveMemberIds: string[]) => <LocalizationProvider initialLocale="en"><ReceiptSplitFlow client={{ parse }} group={{ ...group, inactiveMemberIds }} members={members} onBackToManual={vi.fn()} onSave={onSave} /></LocalizationProvider>
    const { container, rerender } = render(renderReceipt(['c']))
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    expect(screen.queryByRole('button', { name: 'Assign Ramen to Casey' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Blair' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    rerender(renderReceipt(['a', 'c']))
    expect(screen.getByRole('alert')).toHaveTextContent('Your expense has not been saved')
    expect(screen.getByRole('button', { name: 'Add receipt expense' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Paid by' }))
    expect(screen.queryByRole('option', { name: 'Avery' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Casey' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Blair' }))
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ payerId: 'b', shares: { b: 34.56 } }))
  })
  it('keeps manual entry available and handles an empty file selection', async () => {
    const user = userEvent.setup()
    const { container, onBackToManual, parse } = renderFlow()
    expect(screen.getByText('Add a clear receipt photo')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onBackToManual).toHaveBeenCalledOnce()
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [] } })
    expect(parse).not.toHaveBeenCalled()
  })

  it('opens both camera inputs from the visible photo controls', async () => {
    const user = userEvent.setup()
    const { container } = renderFlow()
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]')
    const cameraClick = vi.spyOn(inputs[0], 'click')
    const libraryClick = vi.spyOn(inputs[1], 'click')
    const cameraButtons = screen.getAllByRole('button', { name: /Take photo/ })
    await user.click(cameraButtons[0])
    await user.click(cameraButtons[1])
    await user.click(screen.getByRole('button', { name: /Choose from library/ }))
    expect(cameraClick).toHaveBeenCalledTimes(2)
    expect(libraryClick).toHaveBeenCalledOnce()
  })

  it('reviews, assigns, allocates, tips, and saves one exact expense', async () => {
    const { container, onConfirmed, onSave, parse } = renderFlow()
    const user = await uploadReceipt(container)

    expect(await screen.findByText('Review the receipt')).toBeVisible()
    expect(parse).toHaveBeenCalledWith(expect.objectContaining({ locale: 'en', currency: 'USD' }))
    await user.click(screen.getByRole('button', { name: 'Show receipt details for Ramen' }))
    expect(screen.getByText('Ramen 18.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Hide receipt details for Ramen' }))
    expect(screen.queryByText('Ramen 18.00')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))

    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Casey' }))
    expect(screen.getByText('2 selected')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Review split' }))

    expect(screen.getByLabelText('Tip percentage').closest('.receipt-tip-input')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Paid by' }))
    await user.click(screen.getByRole('option', { name: 'Blair' }))
    await user.click(screen.getByRole('button', { name: 'Tax 8% Charge allocation' }))
    await user.click(screen.getByRole('option', { name: 'Equal among diners' }))
    await user.clear(screen.getByLabelText('Tip percentage'))
    await user.type(screen.getByLabelText('Tip percentage'), '10')
    expect(screen.getByText('$37.76')).toBeVisible()
    const shown = ['Avery', 'Blair', 'Casey'].map(name => [...container.querySelectorAll('article')]
      .find(card => card.querySelector('header b')?.textContent === name)!.querySelector('header strong')!.textContent)
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      groupId: 'group-1',
      title: 'Bao Button',
      amount: 37.76,
      payerId: 'b',
      splitMethod: 'exact',
    }))
    const shares = onSave.mock.calls[0][0].shares as Record<string, number>
    // The tax splits equally among three diners and leaves one cent, which the receipt's ID gives to one of them.
    const extraCents = [Math.round(shares.a * 100) - 2_285, Math.round(shares.b * 100) - 745, Math.round(shares.c * 100) - 745]
    expect(extraCents.sort()).toEqual([0, 0, 1])
    expect(['a', 'b', 'c'].map(id => `$${shares[id].toFixed(2)}`)).toEqual(shown)
    expect(onConfirmed).toHaveBeenCalledOnce()
  })

  it('keeps dish assignment focused and reviewable for a large group', async () => {
    const largeGroup = Array.from({ length: 10 }, (_, index): Member => ({
      id: `person-${index + 1}`,
      name: `Person ${index + 1}`,
      initials: `P${index + 1}`,
      color: `hsl(${index * 30} 40% 75%)`,
    }))
    const { container } = renderFlow({ members: largeGroup })
    const user = await uploadReceipt(container)

    await screen.findByText('Review the receipt')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    expect(screen.getByText('Dish 1 of 2')).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Assign Ramen to Person/ })).toHaveLength(10)
    expect(screen.queryByRole('button', { name: 'Assign Bao to Person 1' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Everyone' }))
    expect(screen.getByText('10 selected')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('button', { name: 'Next dish' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Everyone' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))

    expect(screen.getByText('Dish 2 of 2')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(screen.getByText('Dish 1 of 2')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Everyone' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    expect(container.querySelector('.receipt-person-totals--scrollable')).toBeTruthy()
    expect(container.querySelectorAll('.receipt-person-totals .avatar')).toHaveLength(10)
  })

  it('lets the user edit receipt lines and requires exact reconciliation', async () => {
    const mismatch = { ...receiptDraftFixture, totalCents: 3_500 }
    const { container } = renderFlow({ draft: mismatch })
    const user = await uploadReceipt(container)
    expect(await screen.findByText('Detected charges are $0.44 below the printed total.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()

    await user.click(screen.getByLabelText('Receipt total'))
    await user.keyboard('34.56')
    expect(screen.getByLabelText('Receipt total')).toHaveValue(34.56)
    await user.clear(screen.getByLabelText('Subtotal'))
    await user.type(screen.getByLabelText('Subtotal'), '32.01')
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()
    await user.clear(screen.getByLabelText('Subtotal'))
    await user.type(screen.getByLabelText('Subtotal'), '32')
    await user.clear(screen.getByLabelText('Ramen amount'))
    await user.type(screen.getByLabelText('Ramen amount'), '20.01')
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()
    await user.clear(screen.getByLabelText('Ramen amount'))
    await user.type(screen.getByLabelText('Ramen amount'), '20')
    await user.clear(screen.getAllByLabelText('Item name')[0])
    await user.type(screen.getAllByLabelText('Item name')[0], 'Noodles')
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Choose another photo' }))
    expect(screen.getByText('Add a clear receipt photo')).toBeVisible()
  })

  it('explains and resolves a missing receipt item without changing printed totals', async () => {
    const mismatch = {
      ...receiptDraftFixture,
      items: [
        { ...receiptDraftFixture.items[0], totalCents: 9_122 },
        receiptDraftFixture.items[1],
      ],
      charges: [{ ...receiptDraftFixture.charges[0], amountCents: 838 }],
      subtotalCents: 10_472,
      totalCents: 11_310,
    }
    const { container } = renderFlow({ draft: mismatch })
    const user = await uploadReceipt(container)

    expect(await screen.findByText('Detected items are $1.50 below the printed subtotal.')).toBeVisible()
    expect(screen.getByText('The receipt reader probably missed a line. Add it as a separate item, then rename it if you recognize it.')).toBeVisible()
    expect(screen.getByText('$111.60')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Add missing item · $1.50' }))
    expect(screen.getByLabelText('Unrecognized item amount')).toHaveValue(1.5)
    expect(screen.getByText('$113.10')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Everyone' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Everyone' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    expect(screen.getByRole('button', { name: 'Assign Unrecognized item to Avery' })).toBeVisible()
  })

  it('adds a transparent missing charge while keeping charge allocation explicit', async () => {
    const mismatch = { ...receiptDraftFixture, totalCents: 3_500 }
    const { container } = renderFlow({ draft: mismatch })
    const user = await uploadReceipt(container)

    expect(await screen.findByText('Detected charges are $0.44 below the printed total.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Add missing charge · $0.44' }))
    expect(screen.getByLabelText('Unrecognized charge amount')).toHaveValue(0.44)
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeEnabled()
  })

  it('requires acknowledgment of unresolved lines', async () => {
    const needsReview = {
      ...receiptDraftFixture,
      unresolvedLines: ['Mystery fee 1.00'],
    }
    const { container } = renderFlow({ draft: needsReview, locale: 'zh-CN' })
    const user = await uploadReceipt(container)
    expect(await screen.findByText('Mystery fee 1.00')).toBeVisible()
    expect(screen.getByRole('button', { name: '分配菜品' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('button', { name: '分配菜品' })).toBeEnabled()
  })

  it('shows actionable capture errors and supports retry', async () => {
    const { container } = renderFlow({ parseError: new Error('The receipt AI models are busy. Try again shortly.') })
    await uploadReceipt(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('The receipt AI models are busy')
    await userEvent.click(screen.getByRole('button', { name: 'Choose another photo' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    vi.mocked(prepareReceiptImage).mockRejectedValueOnce('unknown')
    await uploadReceipt(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('Tally could not read this receipt')
  })

  it('explains the receipt-specific usage limit in the selected language', async () => {
    const { container } = renderFlow({
      locale: 'zh-CN',
      parseError: new ReceiptApiError('rate-limit', 'Raw server message'),
    })
    await uploadReceipt(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('当前网络的小票识别次数已用完')
    expect(screen.getByRole('alert')).not.toHaveTextContent('Raw server message')
  })

  it.each([
    ['credits', 'Receipt scanning has reached its current budget.'],
    ['model-unavailable', 'Receipt scanning is temporarily unavailable.'],
    ['invalid-input', 'Tally could not read this receipt.'],
    ['invalid-response', 'The AI could not produce a reliable receipt draft. No expense was saved.'],
  ] as const)('localizes %s receipt failures', async (kind, message) => {
    const { container } = renderFlow({ parseError: new ReceiptApiError(kind, 'Raw server message') })
    await uploadReceipt(container)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('alert')).not.toHaveTextContent('Raw server message')
  })

  it('explains AI output failures in Chinese without blaming the photo', async () => {
    const { container } = renderFlow({ locale: 'zh-CN', parseError: new ReceiptApiError('invalid-response', 'Raw server message') })
    await uploadReceipt(container)
    expect(await screen.findByRole('alert')).toHaveTextContent('AI 未能生成可靠的小票草稿，没有保存任何支出')
    expect(screen.getByRole('alert')).not.toHaveTextContent('更清晰')
  })

  it('supports backtracking, unassigning, charge edits, and an already-charged tip', async () => {
    const tipDraft = {
      ...receiptDraftFixture,
      charges: [
        ...receiptDraftFixture.charges,
        { id: 'tip', type: 'tip' as const, label: 'Tip', amountCents: 300, rateBasisPoints: null, confidence: 'high' as const },
      ],
      totalCents: 3_756,
    }
    const { container } = renderFlow({ draft: tipDraft })
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    await user.clear(screen.getByLabelText('Tax 8% amount'))
    await user.type(screen.getByLabelText('Tax 8% amount'), '2.56')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    expect(screen.getAllByText('Assign this dish before continuing.').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Receipt' }))
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    expect(screen.getByLabelText('Tip percentage')).toBeDisabled()
    expect(screen.getByText('A charged tip is already included on this receipt.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Tax 8% Charge allocation' }))
    await user.click(screen.getByRole('option', { name: 'Equal among diners' }))
    await user.click(screen.getByRole('button', { name: 'Dishes' }))
    expect(screen.getByText('Who had what?')).toBeVisible()
  })

  it('handles low-confidence, missing merchant, nullable details, and a receipt without charges', async () => {
    const simpleDraft = {
      ...receiptDraftFixture,
      merchant: null,
      items: [{
        ...receiptDraftFixture.items[0],
        confidence: 'low' as const,
        details: [{ kind: 'note' as const, label: 'No onions', amountCents: null }],
        sourceLines: [],
      }, {
        ...receiptDraftFixture.items[1],
        details: [],
        sourceLines: [],
      }],
      charges: [],
      subtotalCents: 3_200,
      totalCents: 3_200,
      unresolvedLines: ['Unread line'],
    }
    const { container, onSave } = renderFlow({ draft: simpleDraft })
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    expect(container.querySelector('.receipt-line--check')).toBeTruthy()
    expect(screen.queryByText('Tax & charges')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show receipt details for Bao' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show receipt details for Ramen' }))
    expect(screen.getByText('No onions')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Assign dishes' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getByRole('button', { name: 'Assign Bao to Blair' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    expect(screen.getByLabelText('Expense name')).toHaveValue('Split a receipt')
    expect(screen.queryByText('Charge allocation')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Tip percentage'), '200')
    expect(screen.getByLabelText('Tip percentage')).toHaveValue(100)
    fireEvent.change(screen.getByLabelText('Tip percentage'), { target: { value: '-5' } })
    expect(screen.getByLabelText('Tip percentage')).toHaveValue(0)
    await user.clear(screen.getByLabelText('Expense name'))
    await user.type(screen.getByLabelText('Expense name'), 'Lunch receipt')
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lunch receipt', amount: 32 }))
  })

  it('blocks confirmation if deterministic allocation rejects invalid activity members', async () => {
    const duplicateMembers = [members[0], { ...members[0] }]
    const { container } = render(
      <LocalizationProvider initialLocale="en">
        <ReceiptSplitFlow client={{ parse: vi.fn().mockResolvedValue(receiptDraftFixture) }} group={group} members={duplicateMembers} onBackToManual={vi.fn()} onSave={vi.fn()} />
      </LocalizationProvider>,
    )
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getAllByRole('button', { name: 'Assign Ramen to Avery' })[0])
    await user.click(screen.getByRole('button', { name: 'Next dish' }))
    await user.click(screen.getAllByRole('button', { name: 'Assign Bao to Avery' })[0])
    expect(screen.getByRole('button', { name: 'Review split' })).toBeDisabled()
  })

  it('saves safely without a confirmation analytics callback', async () => {
    const draft = {
      ...receiptDraftFixture,
      items: [receiptDraftFixture.items[0]],
      charges: [],
      subtotalCents: 2_000,
      totalCents: 2_000,
    }
    const onSave = vi.fn()
    const { container } = render(
      <LocalizationProvider initialLocale="en">
        <ReceiptSplitFlow client={{ parse: vi.fn().mockResolvedValue(draft) }} group={group} members={[members[0]]} onBackToManual={vi.fn()} onSave={onSave} />
      </LocalizationProvider>,
    )
    const user = await uploadReceipt(container)
    await screen.findByText('Review the receipt')
    await user.click(screen.getByRole('button', { name: 'Assign dishes' }))
    await user.click(screen.getByRole('button', { name: 'Assign Ramen to Avery' }))
    await user.click(screen.getByRole('button', { name: 'Review split' }))
    await user.click(screen.getByRole('button', { name: 'Add receipt expense' }))
    expect(onSave).toHaveBeenCalledOnce()
  })

  it('covers receipt value helpers', () => {
    expect(receiptSplitTestables.amountInput(123)).toBe('1.23')
    expect(receiptSplitTestables.centsFromInput('bad')).toBe(0)
    expect(receiptSplitTestables.centsFromInput('-1')).toBe(0)
    expect(receiptSplitTestables.chargeSettings(receiptDraftFixture)[0].allocationMethod).toBe('proportional')
    expect(receiptSplitTestables.buildTipCharge(receiptDraftFixture, 0)).toBeNull()
    expect(receiptSplitTestables.buildTipCharge({
      ...receiptDraftFixture,
      charges: [{ ...receiptDraftFixture.charges[0], type: 'tip' }],
    }, 10)).toBeNull()
    expect(receiptSplitTestables.buildTipCharge(receiptDraftFixture, 10)).toMatchObject({ amountCents: 320, rateBasisPoints: 1_000 })
  })

  it('does not save with a missing split and survives an empty member list', async () => {
    const onSave = vi.fn()
    render(
      <LocalizationProvider initialLocale="en">
        <ReceiptSplitFlow client={{ parse: vi.fn() }} group={group} members={[]} onBackToManual={vi.fn()} onSave={onSave} saving />
      </LocalizationProvider>,
    )
    expect(screen.getByText('Add a clear receipt photo')).toBeVisible()
    await waitFor(() => expect(onSave).not.toHaveBeenCalled())
  })
})

it('does not upload a cancelled or dismissed iPhone photo, then accepts a new selection', async () => {
  const user = userEvent.setup()
  const imageA = { dataUrl: 'data:image/jpeg;base64,QQ==', width: 1, height: 1 }
  const imageB = { dataUrl: 'data:image/jpeg;base64,Qg==', width: 2, height: 2 }
  let resolveA!: (photo: typeof imageA) => void
  let resolveB!: (photo: typeof imageB) => void
  const pickPhoto = vi.fn().mockResolvedValueOnce(null)
    .mockImplementationOnce(() => new Promise(done => { resolveA = done }))
    .mockImplementationOnce(() => new Promise(done => { resolveB = done }))
  installDeviceEntry({ ai: null, receipt: null, pickPhoto })
  try {
    const { parse, onSave } = renderFlow()
    const choose = () => user.click(screen.getByRole('button', { name: /Choose from library/ }))
    await choose()
    expect(parse).not.toHaveBeenCalled()
    await choose()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await choose()
    expect(pickPhoto).toHaveBeenCalledTimes(3)
    await act(async () => { resolveA(imageA) })
    expect(parse).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeVisible()
    await act(async () => { resolveB(imageB) })
    expect(await screen.findByText('Review the receipt')).toBeVisible()
    expect(pickPhoto).toHaveBeenCalledWith('library', 'en')
    expect(parse).toHaveBeenCalledOnce()
    expect(parse).toHaveBeenCalledWith(expect.objectContaining({ image: imageB }))
    expect(onSave).not.toHaveBeenCalled()
  } finally {
    installDeviceEntry(undefined)
  }
})

it('ignores a late success or failure from a cancelled receipt request', async () => {
  const { parse, container } = renderFlow()
  for (const fail of [true, false]) {
    let settle!: () => void
    parse.mockImplementationOnce(() => new Promise((resolve, reject) => {
      settle = () => fail ? reject(new Error('late')) : resolve(receiptDraftFixture)
    }))
    const user = await uploadReceipt(container)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => { settle() })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Add a clear receipt photo')).toBeVisible()
  }
})
