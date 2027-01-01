import { iosLive } from '../liveSharing/iosLive'
import { parseLiveActivityHash } from '../liveSharing/liveActivityLink'

export function extractLiveActivityHash(input: string, currentUrl = window.location.href) {
  try {
    const link = input.trim()
    if (iosLive && !link.startsWith(iosLive.inviteBase + '#')) return null
    const url = new URL(link, currentUrl)
    return parseLiveActivityHash(url.hash) ? url.hash : null
  } catch {
    return null
  }
}
