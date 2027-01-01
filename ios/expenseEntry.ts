import { registerPlugin } from '@capacitor/core'
import { createAiExpenseClient } from '../src/features/aiExpense/aiExpenseApi'
import { installDeviceEntry, type PhotoSource } from '../src/features/aiExpense/deviceEntry'
import { createReceiptClient } from '../src/features/receiptSplit/receiptApi'
import type { PreparedReceiptImage } from '../src/features/receiptSplit/receiptImage'
import type { AppLocale } from '../src/i18n/localization'
import type { liveConfig } from './liveConfig'

type ReceiptPicker = {
  pick(options: { source: PhotoSource }): Promise<PreparedReceiptImage | { cancelled: true }>
}

function nativePicker() {
  const plugin = registerPlugin<ReceiptPicker>('TallyReceipt')
  return async (source: PhotoSource, locale: AppLocale) => {
    try {
      const result = await plugin.pick({ source })
      return 'cancelled' in result ? null : result
    } catch (error) {
      const zh = locale === 'zh-CN'
      const code = error instanceof Error && 'code' in error ? error.code : null
      if (code === 'DENIED') throw new Error(zh
        ? '请在“设置”中允许 Tally 使用相机，或从相册中选择小票。'
        : 'Allow camera access for Tally in Settings or choose a receipt from your library.', { cause: error })
      if (code === 'UNAVAILABLE' && source === 'camera') throw new Error(zh
        ? '相机不可用，请从相册中选择小票。'
        : 'Camera unavailable. Choose a receipt from your library.', { cause: error })
      throw new Error(zh ? '无法读取图片，请选择其他小票照片。' : 'Could not open this photo. Choose another receipt image.', { cause: error })
    }
  }
}

export function installExpenseEntry(config: NonNullable<ReturnType<typeof liveConfig>>, native: boolean) {
  installDeviceEntry({
    ai: config.aiEnabled ? createAiExpenseClient(config) : null,
    receipt: config.receiptEnabled ? createReceiptClient(config) : null,
    pickPhoto: config.receiptEnabled && native ? nativePicker() : undefined,
  })
}
