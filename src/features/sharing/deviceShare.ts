type SheetResult = 'shared' | 'cancelled' | 'failed'
type DeviceShare = {
  file(file: File): Promise<SheetResult>
  link(url: string): Promise<SheetResult>
  copy(url: string): Promise<'copied' | 'failed'>
}

// WKWebView cannot reliably download blob URLs. The app installs its own
// delivery methods while browsers keep the existing Web Share fallbacks.
export let deviceShare: DeviceShare | undefined
export function installDeviceShare(adapter: DeviceShare | undefined) {
  deviceShare = adapter
}
