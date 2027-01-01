export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem'>

let installed: DeviceStorage | undefined

/** Only the iOS entry point installs a store, before React reads any activity. */
export function installDeviceStorage(storage: DeviceStorage | undefined) {
  installed = storage
}

export function deviceStorage(): DeviceStorage {
  return installed ?? localStorage
}
