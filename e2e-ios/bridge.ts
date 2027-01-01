import type { Page } from '@playwright/test'

export async function simulateFile(page: Page) {
  const file = {
    contents: null as string | null, locked: false, full: false,
    shared: [] as { method: string; options: Record<string, string> }[],
    cancelled: false, failShare: false,
  }
  await page.exposeFunction('nativeCall', (plugin: string, method: string, options: Record<string, string>) => {
    if (plugin === 'TallyShare') {
      file.shared.push({ method, options })
      if (file.failShare) throw new Error('Sheet unavailable')
      return { completed: !file.cancelled }
    }
    if (plugin !== 'TallyStorage' || file.locked) throw new Error('Unavailable')
    if (method === 'read') return { snapshot: file.contents }
    if (method !== 'write' || file.full || !options) throw new Error('Write failed')
    file.contents = options.snapshot
  })
  await page.addInitScript(() => {
    const header = (name: string, methods: string[]) => ({
      name, methods: methods.map(method => ({ name: method, rtype: 'promise' })),
    })
    Object.assign(window, {
      CapacitorCustomPlatform: { name: 'ios' },
      Capacitor: {
        PluginHeaders: [
          header('TallyStorage', ['read', 'write']),
          header('TallyShare', ['sharePNG', 'shareCSV', 'shareLink', 'copyLink']),
        ],
        nativePromise: Reflect.get(window, 'nativeCall'),
      },
    })
  })
  return file
}
