import { registerPlugin } from '@capacitor/core'
import { installDeviceShare } from '../src/features/sharing/deviceShare'

type Result = { completed: boolean }
type SharePlugin = {
  sharePNG(options: { base64: string }): Promise<Result>
  shareCSV(options: { csv: string; filename: string }): Promise<Result>
  shareLink(options: { url: string }): Promise<Result>
  copyLink(options: { url: string }): Promise<void>
}

function encodePng(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reader.onabort = () => reject(new Error('Image unavailable'))
    reader.readAsDataURL(file)
  })
}

async function present(action: () => Promise<Result>) {
  try {
    return (await action()).completed ? 'shared' : 'cancelled'
  } catch {
    return 'failed'
  }
}

export function installShareSheet() {
  const plugin = registerPlugin<SharePlugin>('TallyShare')
  installDeviceShare({
    file: file => present(async () => file.type === 'image/png'
      ? plugin.sharePNG({ base64: await encodePng(file) })
      : plugin.shareCSV({ csv: await file.text(), filename: file.name })),
    link: url => present(() => plugin.shareLink({ url })),
    async copy(url) {
      try {
        await plugin.copyLink({ url })
        return 'copied'
      } catch {
        return 'failed'
      }
    },
  })
}
