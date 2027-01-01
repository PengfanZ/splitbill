import type { AppLocale } from '../../i18n/localization'
import type { ReceiptClient } from '../receiptSplit/receiptApi'
import type { PreparedReceiptImage } from '../receiptSplit/receiptImage'
import type { AiExpenseClient } from './aiExpenseApi'

export type PhotoSource = 'camera' | 'library'
type DeviceEntry = {
  ai: AiExpenseClient | null
  receipt: ReceiptClient | null
  pickPhoto?: (source: PhotoSource, locale: AppLocale) => Promise<PreparedReceiptImage | null>
}

// Only the iOS bootstrap supplies these clients. Browsers keep their own
// feature switches, image preparation and diagnostic settings.
export let deviceEntry: DeviceEntry | undefined
export function installDeviceEntry(entry: DeviceEntry | undefined) {
  deviceEntry = entry
}
