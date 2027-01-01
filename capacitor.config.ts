import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.pengfanz.tally',
  appName: 'Tally',
  loggingBehavior: 'none',
  webDir: 'dist-ios',
  ios: {
    contentInset: 'automatic',
  },
}

export default config
