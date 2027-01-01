import { deviceStorage } from './deviceStorage'

export function loadBrowserStorageValue<T>(
  key: string,
  parse: (stored: string | null) => T,
  fallback: T,
): T {
  try {
    return parse(deviceStorage().getItem(key))
  } catch {
    return fallback
  }
}

export function saveBrowserStorageValue(key: string, value: unknown) {
  try {
    const serialized = JSON.stringify(value)
    if (serialized !== undefined && deviceStorage().getItem(key) !== serialized) {
      deviceStorage().setItem(key, serialized)
    }
  } catch {
    // Browser storage is optional; keep local and Live workflows usable without it.
  }
}
