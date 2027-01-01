import { installExpenseEntry } from './expenseEntry'
import type { liveConfig } from './liveConfig'
import { installShareSheet } from './share'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { installDeviceStorage } from '../src/data/deviceStorage'
import { openIosStorage, type NativeFiles } from '../src/data/iosStorage'
import { installIosLive } from '../src/features/liveSharing/iosLive'
import { createLiveActivityClient } from '../src/features/liveSharing/liveActivityApi'
import { loadLocale } from '../src/i18n/localization'
import { applyResolvedTheme, getSystemThemePreference, loadThemePreference, resolveTheme } from '../src/theme/theme'

declare const __IOS_LIVE__: ReturnType<typeof liveConfig>

const warning = document.querySelector<HTMLDivElement>('#storage-warning')!
const retry = warning.querySelector('button')!

function showWarning(read: boolean, action: () => void) {
  const zh = (read ? loadLocale() : document.documentElement.lang) === 'zh-CN'
  warning.querySelector('span')!.textContent = read
    ? zh ? '无法打开本机数据。请解锁设备后重试。' : 'Unable to open your activities. Unlock this device and try again.'
    : zh ? '更改尚未保存。请保持应用打开并重试。' : 'Changes aren’t saved yet. Keep Tally open and try again.'
  retry.textContent = zh ? '重试' : 'Retry'
  retry.onclick = action
  warning.hidden = false
}

async function start() {
  const live = __IOS_LIVE__
  let liveCompatible = true
  // The HTTP WebKit preview can run without a bridge. The shipped app must
  // never fall back to a blank browser store when native storage is unavailable.
  const native = location.protocol === 'capacitor:' || Capacitor.isNativePlatform()
  if (native) {
    try {
      const files = registerPlugin<NativeFiles>('TallyStorage')
      const storage = await openIosStorage(files, localStorage, failed => {
        if (failed) showWarning(false, storage.flush)
        else warning.hidden = true
      }, live ? live.supabaseUrl + ' ' + live.inviteBase : undefined)
      liveCompatible = storage.liveCompatible
      installDeviceStorage(storage)
      installShareSheet()
      applyResolvedTheme(resolveTheme(loadThemePreference(), getSystemThemePreference()))
      document.addEventListener('visibilitychange', () => { void storage.flush() })
    } catch {
      showWarning(true, () => location.reload())
      return
    }
  }
  if (live && liveCompatible) {
    installExpenseEntry(live, native)
    installIosLive({ inviteBase: live.inviteBase, client: createLiveActivityClient(live) })
  }
  await import('../src/main')
}

void start()
