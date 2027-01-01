import { deviceShare } from './deviceShare'

export type LinkShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

export async function copyLink(url: string): Promise<'copied' | 'failed'> {
  if (deviceShare) return deviceShare.copy(url)
  if (typeof navigator.clipboard?.writeText !== 'function') return 'failed'
  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}

export async function shareLink(title: string, url: string, text?: string): Promise<LinkShareResult> {
  if (deviceShare) return deviceShare.link(url)
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }

  return copyLink(url)
}
