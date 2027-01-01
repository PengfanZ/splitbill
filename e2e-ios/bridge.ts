import type { Page } from '@playwright/test'

export async function simulateFile(page: Page) {
  const file = {
    contents: null as string | null, locked: false, full: false,
    photos: [] as string[],
    photo: 'cancelled' as 'cancelled' | 'denied' | 'selected',
    shared: [] as { method: string; options: Record<string, string> }[],
    cancelled: false, failShare: false,
  }
  await page.exposeFunction('nativeCall', (plugin: string, method: string, options: Record<string, string>) => {
    if (plugin === 'TallyReceipt') {
      file.photos.push(options.source)
      return file.photo
    }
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
          header('TallyReceipt', ['pick']),
          header('TallyStorage', ['read', 'write']),
          header('TallyShare', ['sharePNG', 'shareCSV', 'shareLink', 'copyLink']),
        ],
        async nativePromise(plugin: string, method: string, options: unknown) {
          const response = await Reflect.get(window, 'nativeCall')(plugin, method, options)
          if (plugin !== 'TallyReceipt') return response
          if (response === 'cancelled') return { cancelled: true }
          if (response === 'denied') throw Object.assign(new Error('Denied'), { code: 'DENIED' })
          const image = document.createElement('canvas')
          return { dataUrl: image.toDataURL('image/jpeg'), width: image.width, height: image.height }
        },
      },
    })
  })
  return file
}
