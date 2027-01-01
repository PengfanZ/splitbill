import { deviceShare } from './deviceShare'
import { calculateSettlements, getSettlementRecipientId, isSettlementPayment, money, spendingExpenses } from '../../domain/expenses'
import { activityCurrency } from '../../domain/currency'
import type { ActivityGroup, Expense, Member } from '../../domain/models'
import { translate, type AppLocale, type Translate } from '../../i18n/localization'

export type ShareResult = 'shared' | 'copied' | 'downloaded' | 'cancelled' | 'failed'
export type ActivitySummaryExportOptions = {
  locale?: AppLocale
  liveUrl?: string
  onNativeShareStart?: () => void
}

export const TALLY_PUBLIC_URL = 'https://pengfanz.github.io/splitbill/'

const CARD_WIDTH = 1080
const MIN_CARD_HEIGHT = 1350
const SETTLEMENT_PANEL_Y = 570
const SETTLEMENT_ROW_HEIGHT = 62
const EXPENSE_ROW_HEIGHT = 86
const LIVE_QR_PANEL_HEIGHT = 300

export const SHARE_MESSAGES: Record<ShareResult, string> = {
  shared: 'PNG summary shared.',
  copied: 'Summary copied. Paste it into any chat.',
  downloaded: 'PNG summary downloaded.',
  cancelled: 'Sharing cancelled.',
  failed: 'Could not export the summary. Please try again.',
}

function memberName(memberMap: Map<string, Member>, memberId: string | null, t: Translate) {
  if (!memberId) return t('common.unknown')
  return memberMap.get(memberId)?.name ?? t('common.unknown')
}

export function buildShareSummary(group: ActivityGroup, members: Member[], expenses: Expense[], options: ActivitySummaryExportOptions = {}) {
  const { locale = 'en', liveUrl } = options
  const t: Translate = (key, variables) => translate(locale, key, variables)
  const currency = activityCurrency(group)
  const memberMap = new Map(members.map(member => [member.id, member]))
  const spending = spendingExpenses(expenses)
  const payments = expenses.filter(isSettlementPayment)
  const total = spending.reduce((sum, item) => sum + item.amount, 0)
  const expenseLines = spending.length
    ? spending.map(item => t('share.expenseLine', {
        title: item.title,
        amount: money(item.amount, currency, locale),
        payer: memberMap.get(item.payerId)?.name ?? t('common.unknown'),
        split: t(item.splitMethod === 'equal' ? 'share.equalSplit' : 'share.exactSplit'),
      }))
    : [t('share.noExpenses')]
  const paymentLines = payments.length
    ? payments.map(item => {
      const recipientId = getSettlementRecipientId(item)
      return t('share.paymentLine', { payer: memberName(memberMap, item.payerId, t), recipient: memberName(memberMap, recipientId, t), amount: money(item.amount, currency, locale) })
    })
    : [t('share.noPayments')]
  const settlements = calculateSettlements(members, expenses)
  const settlementLines = settlements.length
    ? settlements.map(item => t('share.settlementLine', { from: item.from.name, to: item.to.name, amount: money(item.amount, currency, locale) }))
    : [t('share.everyoneSettled')]

  return [
    t('share.summaryTitle', { name: group.name }),
    t('share.totalSpent', { amount: money(total, currency, locale) }),
    '',
    t('share.expenses'),
    ...expenseLines,
    '',
    t('share.recordedSettlements'),
    ...paymentLines,
    '',
    t('share.suggestedPayments'),
    ...settlementLines,
    ...(liveUrl ? ['', t('share.liveAccess'), liveUrl] : []),
    '',
    `${t('share.sharedFrom')} · ${TALLY_PUBLIC_URL}`,
  ].join('\n')
}

export function calculateSummaryCardLayout(expenseCount: number, settlementCount: number, hasLiveQr: boolean) {
  const settlementRows = Math.max(1, settlementCount)
  const expenseRows = Math.max(1, expenseCount)
  const settlementPanelHeight = settlementRows * SETTLEMENT_ROW_HEIGHT + 32
  const expenseHeadingY = SETTLEMENT_PANEL_Y + settlementPanelHeight + 62
  const expensePanelY = expenseHeadingY + 28
  const expensePanelHeight = expenseRows * EXPENSE_ROW_HEIGHT + 32
  const expenseRowsStartY = expensePanelY + 54
  const expensePanelEndY = expensePanelY + expensePanelHeight
  const liveQrPanelY = hasLiveQr ? expensePanelEndY + 42 : null
  const contentEndY = liveQrPanelY === null ? expensePanelEndY : liveQrPanelY + LIVE_QR_PANEL_HEIGHT
  const height = Math.max(MIN_CARD_HEIGHT, contentEndY + 130)
  return { expenseHeadingY, expensePanelHeight, expensePanelY, expenseRowsStartY, height, liveQrPanelY, settlementPanelHeight }
}

function fillRoundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
  context.fill()
}

export async function renderLiveQrSvg(liveUrl: string) {
  const [{ createElement }, { flushSync }, { createRoot }, { QRCodeSVG }] = await Promise.all([
    import('react'),
    import('react-dom'),
    import('react-dom/client'),
    import('qrcode.react'),
  ])
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    flushSync(() => root.render(createElement(QRCodeSVG, {
      value: liveUrl,
      size: 256,
      level: 'M',
      marginSize: 4,
      bgColor: '#ffffff',
      fgColor: '#26231f',
    })))
    const svg = host.querySelector('svg')
    if (!svg) throw new Error('QR code rendering failed')
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    return svg.outerHTML
  } finally {
    root.unmount()
  }
}

async function drawLiveQrCode(context: CanvasRenderingContext2D, liveUrl: string, x: number, y: number, size: number) {
  const svg = await renderLiveQrSvg(liveUrl)
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const qrImage = new Image()
      qrImage.onload = () => resolve(qrImage)
      qrImage.onerror = () => reject(new Error('QR code rendering failed'))
      qrImage.src = objectUrl
    })
    context.drawImage(image, x, y, size, size)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function createSummaryCard(group: ActivityGroup, members: Member[], expenses: Expense[], options: ActivitySummaryExportOptions = {}) {
  const { locale = 'en', liveUrl } = options
  const t: Translate = (key, variables) => translate(locale, key, variables)
  const currency = activityCurrency(group)
  const settlements = calculateSettlements(members, expenses)
  const layout = calculateSummaryCardLayout(expenses.length, settlements.length, Boolean(liveUrl))
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = layout.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')

  const total = spendingExpenses(expenses).reduce((sum, item) => sum + item.amount, 0)
  const memberMap = new Map(members.map(member => [member.id, member]))

  context.fillStyle = '#f7f4ee'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#e8584f'
  context.font = '700 40px Arial, sans-serif'
  context.fillText('Tally.', 72, 82)
  context.fillStyle = '#26231f'
  context.font = '400 70px Georgia, serif'
  context.fillText(group.name, 72, 178, 936)
  context.fillStyle = '#746e67'
  context.font = '500 24px Arial, sans-serif'
  context.fillText(t('share.cardSharing', { count: members.length, unit: t(members.length === 1 ? 'common.person' : 'common.people') }), 74, 225)

  context.fillStyle = '#ffffff'
  fillRoundedRect(context, 72, 278, 936, 190, 24)
  context.fillStyle = '#746e67'
  context.font = '600 22px Arial, sans-serif'
  context.fillText(t('dashboard.totalSpent').toUpperCase(), 112, 330)
  context.fillStyle = '#26231f'
  context.font = '400 74px Georgia, serif'
  context.fillText(money(total, currency, locale), 112, 420)

  context.fillStyle = '#26231f'
  context.font = '700 30px Arial, sans-serif'
  context.fillText(t('share.suggestedPayments'), 72, 540)
  context.fillStyle = '#fce9e6'
  fillRoundedRect(context, 72, SETTLEMENT_PANEL_Y, 936, layout.settlementPanelHeight, 24)
  context.font = '600 25px Arial, sans-serif'
  if (settlements.length) {
    settlements.forEach((item, index) => {
      const y = SETTLEMENT_PANEL_Y + 48 + index * SETTLEMENT_ROW_HEIGHT
      context.fillStyle = '#26231f'
      context.fillText(t('settlement.parties', { from: item.from.name, to: item.to.name }), 108, y, 690)
      context.fillStyle = '#e8584f'
      context.textAlign = 'right'
      context.fillText(money(item.amount, currency, locale), 972, y)
      context.textAlign = 'left'
    })
  } else {
    context.fillStyle = '#16724c'
    context.fillText(t('dashboard.everyoneSettled'), 108, SETTLEMENT_PANEL_Y + 48)
  }

  context.fillStyle = '#26231f'
  context.font = '700 30px Arial, sans-serif'
  context.fillText(t('share.cardActivity'), 72, layout.expenseHeadingY)
  context.fillStyle = '#ffffff'
  fillRoundedRect(context, 72, layout.expensePanelY, 936, layout.expensePanelHeight, 24)
  if (expenses.length) {
    expenses.forEach((item, index) => {
      const y = layout.expenseRowsStartY + index * EXPENSE_ROW_HEIGHT
      const settlementPayment = isSettlementPayment(item)
      const payer = memberName(memberMap, item.payerId, t)
      const recipientId = getSettlementRecipientId(item)
      const recipient = memberName(memberMap, recipientId, t)
      context.fillStyle = settlementPayment ? '#16724c' : '#e8584f'
      fillRoundedRect(context, 104, y - 17, 8, 8, 4)
      context.fillStyle = '#26231f'
      context.font = '600 24px Arial, sans-serif'
      context.fillText(settlementPayment ? t('dashboard.paidPerson', { payer, recipient }) : item.title, 128, y, 650)
      context.fillStyle = '#746e67'
      context.font = '500 19px Arial, sans-serif'
      context.fillText(settlementPayment ? t('dashboard.settlementPayment') : t('share.cardPayerSplit', { payer, split: t(item.splitMethod === 'equal' ? 'dashboard.splitEqually' : 'dashboard.exactSplit') }), 128, y + 28, 650)
      context.fillStyle = '#26231f'
      context.font = '600 24px Arial, sans-serif'
      context.textAlign = 'right'
      context.fillText(money(item.amount, currency, locale), 972, y)
      context.textAlign = 'left'
    })
  } else {
    context.fillStyle = '#746e67'
    context.font = '500 24px Arial, sans-serif'
    context.fillText(t('share.cardNoActivity'), 108, layout.expenseRowsStartY)
  }

  if (liveUrl && layout.liveQrPanelY !== null) {
    context.fillStyle = '#e4f0e9'
    fillRoundedRect(context, 72, layout.liveQrPanelY, 936, LIVE_QR_PANEL_HEIGHT, 24)
    await drawLiveQrCode(context, liveUrl, 98, layout.liveQrPanelY + 26, 248)
    context.fillStyle = '#16724c'
    context.font = '700 20px Arial, sans-serif'
    context.fillText(t('share.cardLiveEyebrow').toUpperCase(), 390, layout.liveQrPanelY + 76, 560)
    context.fillStyle = '#26231f'
    context.font = '700 31px Arial, sans-serif'
    context.fillText(t('share.cardLiveTitle'), 390, layout.liveQrPanelY + 124, 560)
    context.fillStyle = '#746e67'
    context.font = '500 22px Arial, sans-serif'
    context.fillText(t('share.cardLiveHelp'), 390, layout.liveQrPanelY + 165, 560)
    context.fillStyle = '#e8584f'
    context.font = '600 20px Arial, sans-serif'
    context.fillText(t('share.cardLiveWarning'), 390, layout.liveQrPanelY + 215, 560)
  }

  context.fillStyle = '#746e67'
  context.font = '500 21px Arial, sans-serif'
  context.fillText(`${t('share.sharedFrom')} · ${TALLY_PUBLIC_URL}`, 72, layout.height - 50)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG generation failed')), 'image/png')
  })
}

export async function shareActivitySummary(
  title: string,
  text: string,
  image: Blob | null,
  onNativeShareStart?: () => void,
): Promise<ShareResult> {
  const filename = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'tally-summary'}.png`
  if (image) {
    const file = new File([image], filename, { type: 'image/png' })
    if (deviceShare) {
      onNativeShareStart?.()
      return deviceShare.file(file)
    }
    const fileShareData = { files: [file] }
    if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      try {
        if (navigator.canShare(fileShareData)) {
          onNativeShareStart?.()
          await navigator.share(fileShareData)
          return 'shared'
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      }
    }

    try {
      const url = URL.createObjectURL(image)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      return 'downloaded'
    } catch {
      return 'failed'
    }
  }

  if (!image && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }

  if (typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      return 'copied'
    } catch {
      return 'failed'
    }
  }

  return 'failed'
}

export async function exportActivitySummary(group: ActivityGroup, members: Member[], expenses: Expense[], options: ActivitySummaryExportOptions = {}) {
  const title = `${group.name} — Tally`
  const { onNativeShareStart, ...cardOptions } = options
  let image: Blob
  try {
    image = await createSummaryCard(group, members, expenses, cardOptions)
  } catch {
    if (!cardOptions.liveUrl) return 'failed'
    try {
      image = await createSummaryCard(group, members, expenses, { ...cardOptions, liveUrl: undefined })
    } catch {
      return 'failed'
    }
  }
  return shareActivitySummary(title, '', image, onNativeShareStart)
}
