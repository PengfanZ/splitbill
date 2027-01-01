import { isIosApp } from '../../pwa/displayMode'
import type { LiveActivityClient } from './liveActivityConfig'
import { buildLiveActivityUrl, type LiveActivityCredentials } from './liveActivityLink'

type IosLive = { client: LiveActivityClient; inviteBase: string }
export let iosLive: IosLive | undefined

// Installed only by the native entry, before the shared UI mounts.
export function installIosLive(config: IosLive | undefined) {
  iosLive = config
}

export function canOfferLive() {
  return !isIosApp() || Boolean(iosLive)
}

// Browser navigation stays on the current origin. Only outward-facing links
// need the paired web deployment when running in Capacitor.
export function liveInviteUrl(credentials: LiveActivityCredentials) {
  return buildLiveActivityUrl(credentials, iosLive?.inviteBase)
}
